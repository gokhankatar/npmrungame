/**
 * Quiz oynatma (sunucu otoritesi): doğru cevap, süre ve puan yalnızca burada.
 *
 * Yazma maliyeti: quiz başına 2 commit (başlangıç + bitiş). Soru soru ilerleme Redis'tedir.
 *  quiz_attempts/{uid}_{appId}_{hafta}_{zorluk} → oyun başına haftada her zorluk bir kez, yalnızca yukarı doğru
 *  quiz_players/{uid}                   → toplam puan + görülen sorular (aynı soru bir daha gelmez)
 */
import { randomInt } from "node:crypto";
import {
  asLevel,
  openLevels,
  QUIZ_LENGTH,
  QUIZ_LEVELS,
  QUIZ_POINTS,
  QUIZ_SECONDS,
  type QuizAnswerReply,
  quizMix,
  newestFirst,
  type QuizGameCard,
  type QuizLevel,
  type QuizMe,
  type QuizProgress,
  type QuizQuestionView,
  type QuizResult,
  type QuizState,
  weekNo,
} from "~/utils/quiz/quiz";
import { quizKind } from "~/utils/quiz/quizMedia";
import { computeBadgesForUser, quizInvitePath } from "../badges/badgeCron";
import { cacheDel, cacheDelPrefix, cacheGet, cacheSet, cacheSetNx } from "../../infra/cache";
import { adminConfig, fsCommit, fsGet, fsGetMeta, type WriteOp } from "../../infra/firestoreAdmin";
import { type BankQuestion, isConflict, isPlayable, readBank, readIndex } from "./quizBank";
import { rankDirtyOp } from "../ranking/rankDirty";

/** Ağ gecikmesi payı */
const GRACE_MS = 3_000;
/** Deneme haftası bitene kadar yaşamalı (yarım kalan quiz aynı yerden sürer) */
const SESSION_TTL = 8 * 24 * 60 * 60;
const ME_TTL = 5 * 60;
const MIN_HOURS = 1;

const attemptsPath = (id: string) => `quiz_attempts/${id}`;
const playerPath = (uid: string) => `quiz_players/${uid}`;
const sessionKey = (id: string) => `quiz:session:v1:${id}`;
/** Hafta anahtarda: pazartesi 00:00'da eski liste gösterilmesin */
const ME_PREFIX = "quiz:me:v3:";
const meKey = (uid: string) => `${ME_PREFIX}${weekNo()}:${uid}`;
/** Quiz listesi değişti (onay, gizleme, silme): herkes yeni listeyi görsün */
export const clearQuizLists = () => cacheDelPrefix(ME_PREFIX);

type Session = {
  id: string;
  uid: string;
  appId: number;
  name: string;
  header: string;
  /** Oyuncunun seçtiği zorluk (eski oturumlarda yok → orta) */
  level?: QuizLevel;
  questions: BankQuestion[];
  index: number;
  /** Geçerli soru ne zaman gösterildi (0: henüz gösterilmedi) */
  servedAt: number;
  points: number;
  marks: boolean[];
  result: QuizResult | null;
};

type PlayerDoc = {
  points: number;
  played: number;
  perfect: number;
  seen: Record<string, string[]>;
  last: Record<string, { w: number; done: boolean; p: number; c: number; l?: QuizLevel }>;
};

const fail = (statusCode: number, statusMessage: string) => createError({ statusCode, statusMessage });

function toPlayer(d: Record<string, any> | null | undefined): PlayerDoc {
  return {
    points: Number(d?.points) || 0,
    played: Number(d?.played) || 0,
    perfect: Number(d?.perfect) || 0,
    seen: d?.seen && typeof d.seen === "object" ? d.seen : {},
    last: d?.last && typeof d.last === "object" ? d.last : {},
  };
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function shuffleOptions(q: BankQuestion): BankQuestion {
  const order = shuffle([0, 1, 2, 3]);
  return { ...q, options: order.map((i) => q.options[i]!), answer: order.indexOf(q.answer) };
}

/** Onaylı ve bu oyuncunun görmediği sorular, seviyeye göre */
export function unseenByLevel(questions: BankQuestion[], seen: string[]): BankQuestion[][] {
  const used = new Set(seen);
  return QUIZ_LEVELS.map((l) => questions.filter((q) => q.status === "approved" && q.level === l && !used.has(q.id)));
}

/** Seçilen zorluğun 8 sorusu, kolaydan zora; yetmiyorsa null */
export function pickQuestions(questions: BankQuestion[], seen: string[], level: QuizLevel): BankQuestion[] | null {
  const pools = unseenByLevel(questions, seen);
  const mix = quizMix(pools.map((p) => p.length), level);
  return mix && pools.flatMap((p, i) => shuffle(p).slice(0, mix[i]).map(shuffleOptions));
}

const progressOf = (s: Session): QuizProgress => ({
  attemptId: s.id,
  appId: s.appId,
  name: s.name,
  header: s.header,
  level: asLevel(s.level),
  index: s.index,
  total: s.questions.length,
  points: s.points,
  marks: s.marks,
  result: s.result,
});

const saveSession = (s: Session) => cacheSet(sessionKey(s.id), s, SESSION_TTL);

/** Aynı denemeye gelen eşzamanlı istekleri sıraya sokar (aynı soruya iki cevap denenemesin) */
async function withLock<T>(attemptId: string, fn: () => Promise<T>): Promise<T> {
  const key = `quiz:lock:${attemptId}`;
  if (!(await cacheSetNx(key, 30))) throw fail(409, "busy");
  try {
    return await fn();
  } finally {
    await cacheDel(key);
  }
}

async function loadSession(uid: string, attemptId: string): Promise<Session> {
  const s = await cacheGet<Session>(sessionKey(attemptId));
  if (!s || s.uid !== uid) throw fail(404, "no_session");
  return s;
}

// ---------------------------------------------------------------- başlat / sürdür

/** Bu haftaki deneme: yeni kimlik zorluk içerir; eski (zorluksuz) kimlik bu haftadan kalanlar için */
async function findAttempt(gameWeek: string, level: QuizLevel, cfg: ReturnType<typeof adminConfig>) {
  for (const id of [`${gameWeek}_${level}`, gameWeek]) {
    const live = await cacheGet<Session>(sessionKey(id));
    if (live) {
      if (asLevel(live.level) === level) return { id, live, old: null };
      continue;
    }
    const old = await fsGet(attemptsPath(id), cfg);
    if (old && asLevel(old.level) === level) return { id, live: null, old };
  }
  return null;
}

/**
 * Oyun başına haftada her zorluk bir kez, yalnızca yukarı doğru:
 * Kolay bitince Orta ve Zor, Orta bitince Zor açık kalır; Zor bitince quiz o hafta kapanır.
 * Yarım quiz varsa önce o sürer; bitmiş (ya da altta kalan) zorluk istenirse son sonuç gösterilir.
 */
export async function startQuiz(uid: string, appId: number, wanted: QuizLevel): Promise<QuizProgress> {
  const cfg = adminConfig();
  const week = weekNo();
  const key = String(appId);
  const gameWeek = `${uid}_${appId}_${week}`;
  return withLock(gameWeek, async () => {
    const last = toPlayer(await fsGet(playerPath(uid), cfg)).last[key];
    const mine = last?.w === week ? last : null;
    const level = mine && (!mine.done || wanted <= asLevel(mine.l)) ? asLevel(mine.l) : wanted;

    const bank = await readBank(appId, cfg);
    if (!bank) throw fail(404, "no_quiz");
    const base = { uid, appId, name: bank.name, header: bank.header, index: 0, servedAt: 0, points: 0, marks: [] };

    const found = await findAttempt(gameWeek, level, cfg);
    if (found?.live) {
      const live = found.live;
      if (live.index >= live.questions.length && !live.result) await finish(live);
      return progressOf(live);
    }
    if (found?.old) {
      const { id, old } = found;
      if (old.finishedAtMs) {
        const s: Session = { ...base, id, level, questions: [], points: Number(old.points) || 0, marks: old.marks || [], result: null };
        s.index = s.marks.length;
        s.result = resultOf(s, (old.sources as QuizResult["sources"]) || [], []);
        return { ...progressOf(s), total: QUIZ_LENGTH };
      }
      // Redis oturumu kaybolmuş (nadir): aynı sorularla baştan
      const byId = new Map(bank.questions.map((q) => [q.id, q]));
      const qs = ((old.questionIds as string[]) || []).map((q) => byId.get(q)).filter((q): q is BankQuestion => !!q);
      if (qs.length !== QUIZ_LENGTH) throw fail(409, "no_new_questions");
      const s: Session = { ...base, id, level, questions: qs.map(shuffleOptions), result: null };
      await saveSession(s);
      return progressOf(s);
    }

    // Başlamış quiz yukarıda sürer; gizlenen ya da silinen quize yenisi açılmaz
    if (bank.hidden || bank.deleted) throw fail(404, "no_quiz");

    const id = `${gameWeek}_${level}`;
    for (let attempt = 0; ; attempt++) {
      const meta = await fsGetMeta(playerPath(uid), cfg);
      const player = toPlayer(meta?.data);
      const now = player.last[key];
      // Aynı anda gelen başka bir başlatma ya da bitiş araya girdiyse kural yeniden denetlenir
      if (now?.w === week && (!now.done || asLevel(now.l) >= level)) throw fail(409, "level_locked");
      const questions = pickQuestions(bank.questions, player.seen[key] || [], level);
      if (!questions) throw fail(409, "no_new_questions");
      const ids = questions.map((q) => q.id);
      player.seen[key] = [...(player.seen[key] || []), ...ids];
      player.last[key] = { w: week, done: false, p: 0, c: 0, l: level };
      try {
        await fsCommit(
          [
            {
              type: "set",
              path: attemptsPath(id),
              data: { uid, appId, week, level, questionIds: ids, startedAtMs: Date.now() },
              mustNotExist: true,
            },
            playerOp(uid, player, meta?.updateTime),
          ],
          cfg
        );
      } catch (e) {
        if (isConflict(e) && attempt < 3) continue;
        throw e;
      }
      const s: Session = { ...base, id, level, questions, result: null };
      await saveSession(s);
      await cacheDel(meKey(uid));
      return progressOf(s);
    }
  });
}

function playerOp(uid: string, p: PlayerDoc, updateTime?: string): WriteOp {
  return {
    type: "set",
    path: playerPath(uid),
    data: { ...p, updatedAtMs: Date.now() },
    ...(updateTime ? { ifUpdateTime: updateTime } : { mustNotExist: true }),
  };
}

// ---------------------------------------------------------------- soru / cevap

/** Sıradaki soruyu gösterir; süre İLK gösterimde başlar (sayfa yenilemek süreyi sıfırlamaz) */
export async function nextQuestion(uid: string, attemptId: string): Promise<QuizQuestionView> {
  return withLock(attemptId, async () => {
    const s = await loadSession(uid, attemptId);
    const q = s.questions[s.index];
    if (!q) throw fail(409, "finished");
    if (!s.servedAt) {
      s.servedAt = Date.now();
      await saveSession(s);
    }
    return {
      index: s.index,
      text: q.text,
      options: q.options,
      level: asLevel(s.level),
      points: QUIZ_POINTS[asLevel(s.level)],
      remainingMs: Math.max(0, s.servedAt + QUIZ_SECONDS * 1000 - Date.now()),
    };
  });
}

/** choice null: süre doldu / boş geçildi */
export async function answerQuestion(
  uid: string,
  attemptId: string,
  index: number,
  choice: number | null
): Promise<QuizAnswerReply> {
  return withLock(attemptId, async () => {
    const s = await loadSession(uid, attemptId);
    const q = s.questions[s.index];
    if (!q || index !== s.index || !s.servedAt) throw fail(409, "out_of_order");
    const timedOut = Date.now() - s.servedAt > QUIZ_SECONDS * 1000 + GRACE_MS;
    const correct = !timedOut && choice === q.answer;
    const gained = correct ? QUIZ_POINTS[asLevel(s.level)] : 0;
    s.points += gained;
    s.marks.push(correct);
    s.index += 1;
    s.servedAt = 0;
    await saveSession(s);
    // Yazma başarısız olursa oturum durur; startQuiz yeniden dener
    if (s.index >= s.questions.length) {
      await finish(s).catch((e) => console.error("[quiz] finish failed:", String(e?.message || e).slice(0, 120)));
    }
    return { correct, timedOut, correctIndex: q.answer, gained, source: q.source, progress: progressOf(s) };
  });
}

function resultOf(s: Session, sources: QuizResult["sources"], gained: QuizResult["gained"]): QuizResult {
  const correct = s.marks.filter(Boolean).length;
  return {
    points: s.points,
    correct,
    total: QUIZ_LENGTH,
    perfect: correct === QUIZ_LENGTH,
    marks: s.marks,
    sources,
    gained,
  };
}

/** Sonucu yazar (deneme + oyuncu toplamı tek commit'te, iki kez eklenemez) ve rozetleri tazeler */
async function finish(s: Session) {
  const cfg = adminConfig();
  const sources = [...new Map(s.questions.map((q) => [q.source.url, q.source])).values()];
  const r = resultOf(s, sources, []);
  for (let attempt = 0; ; attempt++) {
    const [a, p] = await Promise.all([fsGetMeta(attemptsPath(s.id), cfg), fsGetMeta(playerPath(s.uid), cfg)]);
    if (!a) throw new Error("attempt_missing");
    if (a.data.finishedAtMs) break;
    const player = toPlayer(p?.data);
    player.points += r.points;
    player.played += 1;
    if (r.perfect) player.perfect += 1;
    const week = Number(a.data.week);
    player.last[String(s.appId)] = { w: week, done: true, p: r.points, c: r.correct, l: asLevel(s.level) };
    try {
      await fsCommit(
        [
          {
            type: "set",
            path: attemptsPath(s.id),
            data: { finishedAtMs: Date.now(), points: r.points, correct: r.correct, marks: s.marks, sources },
            ifUpdateTime: a.updateTime,
          },
          playerOp(s.uid, player, p?.updateTime),
          // İlk quizini bitirdi → "hiç quiz çözdün mü?" daveti kalksın
          ...(player.played === 1 ? [{ type: "delete" as const, path: quizInvitePath(s.uid) }] : []),
          // Sıralama puanı bir sonraki turda (en geç 15 dk) yeniden hesaplanır
          rankDirtyOp(s.uid, "quiz"),
        ],
        cfg
      );
      break;
    } catch (e) {
      if (isConflict(e) && attempt < 3) continue;
      throw e;
    }
  }
  const badges = await computeBadgesForUser(s.uid, cfg, { force: true }).catch(() => null);
  r.gained = (badges?.gained || []).filter((g) => g.id.startsWith("quiz_"));
  s.result = r;
  await saveSession(s);
  await cacheDel(meKey(s.uid));
}

// ---------------------------------------------------------------- oyuncunun listesi

type Owned = { appId: number; playtimeForeverMin: number; playtime2WeeksMin: number };

async function ownedGames(steamId: string): Promise<Map<number, Owned>> {
  if (!/^\d{17}$/.test(steamId)) return new Map();
  const r = await $fetch<{ data?: { games?: Owned[] } }>("/api/steam/owned-games", {
    query: { steamId },
  }).catch(() => null);
  return new Map((r?.data?.games || []).map((g) => [Number(g.appId), g]));
}

/** Son oynadığı ve en çok oynadığı oyunların quizi önce gelir */
export async function quizMe(uid: string): Promise<QuizMe> {
  const key = meKey(uid);
  const hit = await cacheGet<QuizMe>(key);
  if (hit) return hit;
  const cfg = adminConfig();
  const index = (await readIndex(cfg)).filter(isPlayable);
  const [playerRaw, user] = await Promise.all([
    fsGet(playerPath(uid), cfg),
    index.length ? fsGet(`registered_users/${uid}`, cfg) : null,
  ]);
  const player = toPlayer(playerRaw);
  const owned = await ownedGames(String(user?.steamId || "").trim());
  const week = weekNo();
  const games: QuizGameCard[] = await Promise.all(
    index.map(async (g) => {
      const k = String(g.appId);
      const last = player.last[k];
      const mine = last?.w === week ? last : null;
      let state: QuizState = "ready";
      let open: QuizLevel[] = [];
      if (mine && !mine.done) state = "resume";
      else {
        const seen = player.seen[k] || [];
        const bank = seen.length ? await readBank(g.appId, cfg) : null;
        open = openLevels(seen.length ? unseenByLevel(bank?.questions || [], seen).map((p) => p.length) : g.approved);
        // Bu hafta bitirdiyse yalnızca üstündeki zorluklar; kalmadıysa quiz haftaya kadar kapanır
        if (mine) {
          open = open.filter((l) => l > asLevel(mine.l));
          if (!open.length) state = "done";
        } else if (!open.length) state = "soon";
      }
      const o = owned.get(g.appId);
      const hours = Math.round((o?.playtimeForeverMin || 0) / 60);
      return {
        appId: g.appId,
        name: g.name,
        header: g.header,
        poster: g.poster,
        hours: hours >= MIN_HOURS ? hours : 0,
        recent: (o?.playtime2WeeksMin || 0) > 0,
        at: g.generatedAtMs,
        state,
        open,
        level: asLevel(last?.l),
        cleared: mine?.done ? asLevel(mine.l) : 0,
        points: mine?.done ? mine.p : 0,
        correct: mine?.done ? mine.c : 0,
      };
    })
  );
  // Önce oyunlar; özetteki davet ilk sıradakini gösterir. Quizler sayfası kendi içinde en yeniye göre dizer
  const media = (g: QuizGameCard) => Number(quizKind(g.appId) !== "game");
  games.sort((a, b) => media(a) - media(b) || Number(b.recent) - Number(a.recent) || b.hours - a.hours || newestFirst(a, b));
  const me: QuizMe = { points: player.points, played: player.played, perfect: player.perfect, games };
  await cacheSet(key, me, ME_TTL);
  return me;
}
