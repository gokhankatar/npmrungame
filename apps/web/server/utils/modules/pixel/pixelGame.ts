/**
 * Piksel Avı oyun akışı.
 *
 * - Oturum `pixel_sessions/{sid}`: hedef (ad, görsel) yalnızca sunucuda durur; istemciye cevap ancak oyun bitince döner.
 * - Görsel sunucuda küçültülüp gönderilir (`pixelImage`): asıl kapak, oyun bitmeden tarayıcıya hiç gitmez.
 * - Günün görseli: `pixel_daily/{tarih}` herkese aynı; sid = `{uid}_d{tarih}`.
 * - Düello `pixel_duels/{id}`: 2-6 kişi; 4 ve 6 kişide 2'li takımlar. Açan bir hak harcar (`pixel_quota/{uid}`), davetliler ücretsiz.
 *   Her oyuncunun düellosu `pixel_duel_refs/{uid}_{id}` ile bulunur.
 * - Düello sırayla oynanır (satranç gibi): aynı görsel herkese, sıra tek kişide; tahmin ya da pas edince sıra öbür tarafa geçer.
 *   Durum düello belgesinin `game` alanında. Her hamleden sonra düellodaki herkese WebSocket ile "pixel.duel" haberi gider.
 *   Süre (DUEL_TURN_MS) dolunca sayfası açık olan biri `tick` ister, sunucu süreyi kendisi denetleyip otomatik pas yazar.
 *   Kimse bakmıyorsa süre işlemez: sırası gelen döndüğünde süresi baştan başlar.
 * - Yazmalar `ifRev` ile: aynı anda gelen iki hamle sırayı iki kez ilerletemez.
 */
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { levelFromXp } from "~/utils/badges/badges";
import {
  DUEL_DAYS,
  DUEL_MIN_LEVEL,
  DUEL_MONTHLY,
  DUEL_REVEAL_MS,
  DUEL_ROUNDS,
  DUEL_TURN_MS,
  PIXEL_MAX_TRIES,
  PIXEL_STEPS,
  pixelMonth,
  pixelScore,
  pixelToday,
  duelOrder,
  duelTeams,
  DUEL_MAX_PLAYERS,
  type DuelGame,
  type DuelKind,
  type DuelMove,
  type DuelRoundResult,
  type DuelSummary,
  type PixelMe,
  type PixelState,
  type PixelTry,
} from "~/utils/pixel/pixelHunt";
import { docBatchGet, docCommit, docGet, docGetMeta, docList, docQueryEq, type WriteOp } from "../../infra/docStore";
import { apiFetch } from "../../integrations/api/apiClient";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";
import { nameMatches, pickItems, poolItem, type PoolItem } from "./pixelPool";

const TRIES = 6;
const sessPath = (sid: string) => `pixel_sessions/${sid}`;
const duelPath = (id: string) => `pixel_duels/${id}`;
const quotaPath = (uid: string) => `pixel_quota/${uid}`;

type Target = Pick<PoolItem, "ref" | "kind" | "name" | "alts" | "year" | "img">;
type Session = {
  uid: string;
  target: Target;
  tries: PixelTry[];
  done: boolean;
  solved: boolean;
  score: number;
  mode: "daily";
  startedAt: number;
  doneAt?: number;
};

const targetOf = (p: PoolItem): Target => ({ ref: p.ref, kind: p.kind, name: p.name, alts: p.alts, year: p.year, img: p.img });

function publicState(sid: string, s: Session): PixelState {
  const wrong = s.tries.filter((t) => !t.ok).length;
  return {
    sid,
    kind: s.target.kind,
    tries: s.tries,
    step: s.done ? PIXEL_STEPS.length : Math.min(wrong, PIXEL_STEPS.length - 1),
    done: s.done,
    solved: s.solved,
    score: s.score,
    answer: s.done ? { name: s.target.name, year: s.target.year } : null,
    mode: s.mode,
  };
}

async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e: any) {
      if (attempt >= TRIES || e?.statusCode) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}

/* ------------------------------------------------------------------ rozet sayaçları */

/** `pixel_stats/{uid}`: bilinen görsel ve kazanılan düello sayısı (rozetler buradan okur) */
async function bumpStats(uid: string, add: { solved?: number; wins?: number }) {
  await retry(async () => {
    const meta = await docGetMeta(`pixel_stats/${uid}`);
    const d = meta?.data || {};
    await docCommit([
      {
        type: "set",
        path: `pixel_stats/${uid}`,
        data: { uid, solved: (Number(d.solved) || 0) + (add.solved || 0), wins: (Number(d.wins) || 0) + (add.wins || 0), updatedAtMs: Date.now() },
        ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }),
      },
    ]);
  }).catch((e) => console.warn("[pixel] sayaç yazılamadı:", e?.message || e));
}

/* ------------------------------------------------------------------ günün görseli */

async function dailyTarget(date: string): Promise<Target> {
  const path = `pixel_daily/${date}`;
  const hit = await docGet(path);
  if (hit?.target) return hit.target as Target;
  const [p] = await pickItems(`daily:${date}`, 1);
  const target = targetOf(p!);
  try {
    await docCommit([{ type: "set", path, data: { target, at: Date.now() }, mustNotExist: true }]);
    return target;
  } catch {
    // Aynı anda başka istek yazdı: onunkini kullan
    const again = await docGet(path);
    if (again?.target) return again.target as Target;
    throw createError({ statusCode: 503, statusMessage: "daily_unavailable" });
  }
}

export async function startDaily(uid: string): Promise<PixelState> {
  const date = pixelToday();
  const sid = `${uid}_d${date}`;
  const have = (await docGet(sessPath(sid))) as Session | null;
  if (have) return publicState(sid, have);
  const s: Session = { uid, target: await dailyTarget(date), tries: [], done: false, solved: false, score: 0, mode: "daily", startedAt: Date.now() };
  try {
    await docCommit([{ type: "set", path: sessPath(sid), data: s, mustNotExist: true }]);
  } catch {
    return publicState(sid, ((await docGet(sessPath(sid))) as Session) ?? s);
  }
  return publicState(sid, s);
}

/* ------------------------------------------------------------------ tahmin */

export async function guess(uid: string, sid: string, input: { ref?: string; text?: string; skip?: boolean }): Promise<PixelState> {
  return retry(async () => {
    const meta = await docGetMeta(sessPath(sid));
    const s = meta?.data as Session | undefined;
    if (!meta || !s || s.uid !== uid) throw createError({ statusCode: 404, statusMessage: "session_not_found" });
    if (s.done) return publicState(sid, s);
    const text = String(input.text || "").trim().slice(0, 120);
    const skip = !!input.skip;
    if (!skip && !text && !input.ref) throw createError({ statusCode: 400, statusMessage: "empty_guess" });
    const ok = !skip && ((!!input.ref && input.ref === s.target.ref) || nameMatches(s.target, text));
    // Seçilen öneriyi gösterirken kendi adını yazarız (istemcinin yolladığı metin değil)
    const label = skip ? "" : input.ref ? ((await poolItem(input.ref))?.name ?? text) : text;
    const tries = [...s.tries, { text: label, ok, ...(skip ? { skip: true } : {}) }];
    const wrong = tries.filter((t) => !t.ok).length;
    const done = ok || tries.length >= PIXEL_MAX_TRIES;
    const next: Session = { ...s, tries, done, solved: ok, score: pixelScore(wrong, ok), ...(done ? { doneAt: Date.now() } : {}) };
    await docCommit([{ type: "set", path: sessPath(sid), data: next, ifRev: meta.rev }]);
    if (ok) await bumpStats(uid, { solved: 1 });
    return publicState(sid, next);
  });
}

/* ------------------------------------------------------------------ görsel */

const sourceMem = new Map<string, Buffer>();
async function source(url: string): Promise<Buffer> {
  const hit = sourceMem.get(url);
  if (hit) return hit;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw createError({ statusCode: 502, statusMessage: "image_unavailable" });
  const buf = Buffer.from(await res.arrayBuffer());
  if (sourceMem.size > 60) sourceMem.delete(sourceMem.keys().next().value!);
  sourceMem.set(url, buf);
  return buf;
}

/** Görselin bir adımı: `step` null ise tam boy (cevap açık), değilse küçük (pikselli) */
async function render(img: string, step: number | null): Promise<{ body: Buffer; type: string }> {
  const buf = await source(img);
  if (step == null) return { body: await sharp(buf).resize({ width: 400, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer(), type: "image/jpeg" };
  const w = PIXEL_STEPS[Math.min(step, PIXEL_STEPS.length - 1)]!;
  // Çok küçük PNG: istemci büyütüp "pixelated" çizer. Oranı korumak için yükseklik kendiliğinden
  return { body: await sharp(buf).resize({ width: w }).png().toBuffer(), type: "image/png" };
}

/** Oturumun o anki adımındaki görsel: oyun sürerken küçük (pikselli), bitince tam boy */
export async function pixelImage(uid: string, sid: string): Promise<{ body: Buffer; type: string }> {
  const s = (await docGet(sessPath(sid))) as Session | null;
  if (!s || s.uid !== uid) throw createError({ statusCode: 404, statusMessage: "session_not_found" });
  return render(s.target.img, s.done ? null : s.tries.filter((t) => !t.ok).length);
}

/**
 * Düellonun görseli: açık tur o anki netlikte; bitmiş bir tur (`round` < açık tur) tam boy.
 * Asıl kapak tur bitmeden tarayıcıya gitmez.
 */
export async function duelImage(uid: string, id: string, round?: number): Promise<{ body: Buffer; type: string }> {
  const d = (await docGet(duelPath(id))) as DuelDoc | null;
  if (!d || !d.players?.includes(uid) || !d.game) throw createError({ statusCode: 404, statusMessage: "duel_not_found" });
  const g = d.game;
  const r = round ?? g.round;
  if (r < 0 || r >= DUEL_ROUNDS || r > g.round) throw createError({ statusCode: 400, statusMessage: "bad_round" });
  return render(d.targets[r]!.img, r < g.round || d.status === "done" ? null : g.moves.length);
}

/* ------------------------------------------------------------------ düello */

type DuelDoc = {
  host: string;
  kind: DuelKind;
  /** Oyuncular sırayla; takım düzeninde [0,1] [2,3] [4,5] birer takım */
  players: string[];
  names: Record<string, { name: string; photo: string | null }>;
  targets: Target[];
  /** Tur puanları: turu bilen puanı alır, öteki herkes 0 (sıralama buradan) */
  scores: Record<string, (number | null)[]>;
  createdAt: number;
  expiresAt: number;
  status: "open" | "done";
  /** Sırayla oyun; eski düellolarda yok */
  order?: string[];
  game?: GameDoc;
};
type GameDoc = {
  round: number;
  /** Sıradaki oyuncunun `order` içindeki yeri */
  turnIdx: number;
  /** Sıranın başladığı an (tur arasında DUEL_REVEAL_MS ileride) */
  turnAt: number;
  moves: DuelMove[];
  rounds: DuelRoundResult[];
};
/** Oyuncunun düellolarını bulmak için: `pixel_duel_refs/{uid}_{id}` */
const refPath = (uid: string, id: string) => `pixel_duel_refs/${uid}_${id}`;

/* ---- anlık haber ---- */

/** Oyuncu listesi düello boyunca değişmez: her hamlede düelloyu yeniden okumamak için */
const playersMem = new Map<string, string[]>();
async function tellDuel(id: string, players?: string[]) {
  try {
    let uids = players ?? playersMem.get(id);
    if (!uids) uids = (((await docGet(duelPath(id))) as DuelDoc | null)?.players ?? []) as string[];
    if (!uids.length) return;
    if (playersMem.size > 500) playersMem.delete(playersMem.keys().next().value!);
    playersMem.set(id, uids);
    await apiFetch("/internal/live/send", { method: "POST", body: { uids, type: "pixel.duel", id } });
  } catch (e: any) {
    // Haber yalnızca hızlandırır: gitmezse sayfa yoklamayla yetişir
    console.warn("[pixel] düello haberi gitmedi:", e?.message || e);
  }
}

const profileName = (d: Record<string, any> | null | undefined) =>
  [d?.firstName, d?.lastName].filter(Boolean).join(" ").trim() || String(d?.displayName || d?.username || "").trim() || "Oyuncu";
const profilePhoto = (d: Record<string, any> | null | undefined) => (d?.avatarUrl || d?.photoURL || null) as string | null;

async function levelOf(uid: string) {
  const d = await docGet(`registered_users/${uid}`);
  return levelFromXp(Number(d?.badgeXp) || 0).level;
}

async function quotaLeft(uid: string) {
  const q = await docGet(quotaPath(uid));
  const used = q?.month === pixelMonth() ? Number(q.used) || 0 : 0;
  return Math.max(0, DUEL_MONTHLY - used);
}

const sum = (s: (number | null)[] | undefined) => (s || []).reduce<number>((a, x) => a + (x && x > 0 ? x : 0), 0);
const teamOf = (d: Pick<DuelDoc, "players">, i: number) => (duelTeams(d.players.length) ? Math.floor(i / 2) : i);

/** Sıralama: takım (ya da oyuncu) toplamına göre; eşitlikte aynı sıra */
function ranks(d: DuelDoc): Map<number, number> {
  const totals = new Map<number, number>();
  d.players.forEach((u, i) => totals.set(teamOf(d, i), (totals.get(teamOf(d, i)) || 0) + sum(d.scores[u])));
  const out = new Map<number, number>();
  for (const [team, t] of totals) out.set(team, 1 + [...totals.values()].filter((x) => x > t).length);
  return out;
}

/** Bu turda bilen kaç puan alır: her yanlış ya da pas bir puan götürür */
const pointsAt = (moves: number) => pixelScore(moves, true);

function gameOf(d: DuelDoc): DuelGame | null {
  const g = d.game;
  if (!g || !d.order) return null;
  const open = d.status === "open" && g.round < DUEL_ROUNDS;
  return {
    round: g.round,
    kind: open ? d.targets[g.round]!.kind : null,
    step: g.moves.length,
    moves: open ? g.moves : [],
    turn: open ? d.order[g.turnIdx] ?? null : null,
    turnAt: open ? g.turnAt : null,
    turnEndsAt: open ? g.turnAt + DUEL_TURN_MS : null,
    points: open ? pointsAt(g.moves.length) : 0,
    rounds: g.rounds,
  };
}

function summary(id: string, d: DuelDoc, uid: string): DuelSummary {
  const expired = d.status === "open" && (Date.now() > d.expiresAt || !d.game);
  const done = d.status === "done";
  const myTeam = teamOf(d, d.players.indexOf(uid));
  const game = gameOf(d);
  return {
    id,
    kind: d.kind,
    teams: duelTeams(d.players.length),
    players: d.players.map((u, i) => {
      const s = d.scores[u] || Array(DUEL_ROUNDS).fill(null);
      return { uid: u, name: d.names[u]?.name || "Oyuncu", photo: d.names[u]?.photo ?? null, scores: s, total: sum(s), team: teamOf(d, i) };
    }),
    me: uid,
    host: d.host === uid,
    createdAt: d.createdAt,
    expiresAt: d.expiresAt,
    status: done ? "done" : expired ? "expired" : "open",
    myTurn: !done && !expired && game?.turn === uid,
    game,
    serverNow: Date.now(),
    rank: done ? ranks(d).get(myTeam) ?? null : null,
  };
}

export async function pixelMe(uid: string): Promise<PixelMe> {
  const date = pixelToday();
  const [daily, level, left, refs] = await Promise.all([
    docGet(sessPath(`${uid}_d${date}`)) as Promise<Session | null>,
    levelOf(uid),
    quotaLeft(uid),
    docQueryEq("pixel_duel_refs", "uid", uid),
  ]);
  const ids = refs
    .sort((a, b) => Number(b.data.at) - Number(a.data.at))
    .slice(0, 30)
    .map((r) => String(r.data.duelId));
  const docs = ids.length ? await docBatchGet(ids.map(duelPath)) : new Map<string, Record<string, any>>();
  const owner = uid === SERVER_OWNER_UID;
  const duels = ids.flatMap((id) => {
    const d = docs.get(duelPath(id)) as DuelDoc | undefined;
    return d ? [summary(id, d, uid)] : [];
  });
  return {
    date,
    daily: daily ? publicState(`${uid}_d${date}`, daily) : null,
    level,
    duel: { allowed: owner || level >= DUEL_MIN_LEVEL, left: owner ? DUEL_MONTHLY : left, limit: DUEL_MONTHLY, need: DUEL_MIN_LEVEL },
    duels,
  };
}

/** Kabul edilmiş arkadaşlar (davet listesi) */
export async function duelFriends(uid: string) {
  const rows = await docList(`registered_users/${uid}/social`, ["status"]);
  const ids = rows.filter((r) => r.data.status === "accepted" && r.id !== uid).map((r) => r.id).slice(0, 100);
  const docs = await docBatchGet(ids.map((id) => `registered_users/${id}`));
  return ids.flatMap((id) => {
    const d = docs.get(`registered_users/${id}`);
    return d ? [{ uid: id, name: profileName(d), photo: profilePhoto(d) }] : [];
  });
}

/** friends: davet sırası önemli (takım düzeninde ilk seçilen, açanın takım arkadaşı) */
export async function createDuel(uid: string, friends: string[], kind: DuelKind): Promise<DuelSummary> {
  const invited = [...new Set(friends)].filter((f) => f !== uid);
  if (!invited.length || invited.length > DUEL_MAX_PLAYERS - 1) throw createError({ statusCode: 400, statusMessage: "bad_players" });
  const owner = uid === SERVER_OWNER_UID;
  const meDoc = await docGet(`registered_users/${uid}`);
  if (!owner && levelFromXp(Number(meDoc?.badgeXp) || 0).level < DUEL_MIN_LEVEL) throw createError({ statusCode: 403, statusMessage: "level" });
  const [rels, profiles] = await Promise.all([
    docBatchGet(invited.map((f) => `registered_users/${uid}/social/${f}`)),
    docBatchGet(invited.map((f) => `registered_users/${f}`)),
  ]);
  for (const f of invited) {
    if (rels.get(`registered_users/${uid}/social/${f}`)?.status !== "accepted" || !profiles.get(`registered_users/${f}`)) {
      throw createError({ statusCode: 403, statusMessage: "not_friend" });
    }
  }

  const id = randomBytes(8).toString("base64url");
  const now = Date.now();
  const players = [uid, ...invited];
  const targets = (await pickItems(`duel:${id}`, DUEL_ROUNDS, kind === "mix" ? undefined : kind)).map(targetOf);
  const names: DuelDoc["names"] = { [uid]: { name: profileName(meDoc), photo: profilePhoto(meDoc) } };
  for (const f of invited) {
    const d = profiles.get(`registered_users/${f}`);
    names[f] = { name: profileName(d), photo: profilePhoto(d) };
  }
  const duel: DuelDoc = {
    host: uid,
    kind,
    players,
    names,
    targets,
    scores: Object.fromEntries(players.map((u) => [u, Array(DUEL_ROUNDS).fill(null)])),
    createdAt: now,
    expiresAt: now + DUEL_DAYS * 86_400_000,
    status: "open",
    order: duelOrder(players),
    // Açan başlar; davetliler gelene kadar süre işlemez (kimse bakmıyorsa tick gelmez)
    game: { round: 0, turnIdx: 0, turnAt: now, moves: [], rounds: [] },
  };
  const ops: WriteOp[] = [
    { type: "set", path: duelPath(id), data: duel, mustNotExist: true },
    ...players.map((u): WriteOp => ({ type: "set", path: refPath(u, id), data: { uid: u, duelId: id, at: now } })),
    ...invited.map((f): WriteOp => ({
      type: "set",
      path: `registered_users/${f}/notifications/pixel_duel_${id}`,
      data: { type: "pixel_duel", duelId: id, count: players.length, fromUid: uid, fromName: names[uid]!.name, fromPhoto: names[uid]!.photo, read: false, createdAtMs: now },
    })),
  ];
  await retry(async () => {
    const q = await docGetMeta(quotaPath(uid));
    const month = pixelMonth();
    const used = q?.data.month === month ? Number(q.data.used) || 0 : 0;
    if (!owner && used >= DUEL_MONTHLY) throw createError({ statusCode: 403, statusMessage: "no_rights" });
    await docCommit([{ type: "set", path: quotaPath(uid), data: { uid, month, used: used + 1 }, ...(q ? { ifRev: q.rev } : { mustNotExist: true }) }, ...ops]);
  });
  // Davetlilerin açık sayfası listeyi hemen yeniler
  void tellDuel(id, players);
  return summary(id, duel, uid);
}

async function readDuel(uid: string, id: string) {
  const meta = await docGetMeta(duelPath(id));
  const d = meta?.data as DuelDoc | undefined;
  if (!meta || !d || !d.players?.includes(uid)) throw createError({ statusCode: 404, statusMessage: "duel_not_found" });
  return { d, rev: meta.rev };
}

export async function getDuel(uid: string, id: string): Promise<DuelSummary> {
  return summary(id, (await readDuel(uid, id)).d, uid);
}

const playable = (d: DuelDoc) => d.status === "open" && !!d.game && !!d.order && Date.now() <= d.expiresAt;

/**
 * Düelloyu açar. Sıra sendeyse ve süren kimse bakmazken dolduysa süre baştan başlar
 * (kimse yokken otomatik pas birikmesin).
 */
export async function openDuel(uid: string, id: string): Promise<DuelSummary> {
  return retry(async () => {
    const { d, rev } = await readDuel(uid, id);
    const g = d.game;
    const now = Date.now();
    if (!playable(d) || !g || d.order![g.turnIdx] !== uid || now < g.turnAt + DUEL_TURN_MS) return summary(id, d, uid);
    const next: DuelDoc = { ...d, game: { ...g, turnAt: now } };
    await docCommit([{ type: "set", path: duelPath(id), data: { game: next.game }, mask: ["game"], ifRev: rev }]);
    void tellDuel(id, d.players);
    return summary(id, next, uid);
  });
}

/** Hamleyi işler: bilen turu alır; değilse sıra bir sonrakine geçer, 6 hamlede bilen çıkmazsa tur boş geçer */
function applyMove(d: DuelDoc, move: DuelMove, now: number): { next: DuelDoc; roundDone: DuelRoundResult | null } {
  const g = d.game!;
  const order = d.order!;
  const r = g.round;
  const moves = [...g.moves, move];
  let roundDone: DuelRoundResult | null = null;
  let game: GameDoc;
  let scores = d.scores;
  let status = d.status;
  if (move.ok || moves.length >= PIXEL_MAX_TRIES) {
    const t = d.targets[r]!;
    const points = move.ok ? pointsAt(g.moves.length) : 0;
    roundDone = { winner: move.ok ? move.uid : null, points, answer: { name: t.name, year: t.year }, kind: t.kind, moves };
    scores = Object.fromEntries(d.players.map((u) => {
      const s = [...(d.scores[u] || Array(DUEL_ROUNDS).fill(null))];
      s[r] = u === roundDone!.winner ? points : 0;
      return [u, s];
    }));
    const nr = r + 1;
    if (nr >= DUEL_ROUNDS) status = "done";
    // Her tur bir sonraki oyuncu başlar; cevap gösterilirken süre işlemez
    game = { round: nr, turnIdx: nr % order.length, turnAt: now + DUEL_REVEAL_MS, moves: [], rounds: [...g.rounds, roundDone] };
  } else {
    game = { ...g, moves, turnIdx: (g.turnIdx + 1) % order.length, turnAt: now };
  }
  return { next: { ...d, scores, status, game }, roundDone };
}

async function commitMove(id: string, d: DuelDoc, rev: string, move: DuelMove) {
  const now = Date.now();
  const { next, roundDone } = applyMove(d, move, now);
  const ops: WriteOp[] = [{ type: "set", path: duelPath(id), data: { game: next.game, scores: next.scores, status: next.status }, mask: ["game", "scores", "status"], ifRev: rev }];
  const finished = next.status === "done";
  if (finished) {
    const r = ranks(next);
    next.players.forEach((u, i) => {
      if (u === move.uid) return;
      ops.push({
        type: "set",
        path: `registered_users/${u}/notifications/pixel_result_${id}`,
        data: { type: "pixel_result", duelId: id, count: r.get(teamOf(next, i)) ?? 1, fromUid: move.uid, fromName: d.names[move.uid]?.name || "Oyuncu", fromPhoto: d.names[move.uid]?.photo ?? null, read: false, createdAtMs: now },
      });
    });
  }
  await docCommit(ops);
  return { next, roundDone, finished };
}

async function afterMove(id: string, next: DuelDoc, roundDone: DuelRoundResult | null, finished: boolean) {
  if (roundDone?.winner) await bumpStats(roundDone.winner, { solved: 1 });
  if (finished) {
    // Birinci takımdaki (ya da birinci) herkes bir galibiyet kazanır
    const r = ranks(next);
    await Promise.all(next.players.filter((_, i) => r.get(teamOf(next, i)) === 1).map((u) => bumpStats(u, { wins: 1 })));
  }
  void tellDuel(id, next.players);
}

/** Sırası gelen oyuncunun tahmini ya da pası */
export async function duelMove(uid: string, id: string, input: { ref?: string; text?: string; skip?: boolean }): Promise<DuelSummary> {
  const text = String(input.text || "").trim().slice(0, 120);
  const skip = !!input.skip;
  if (!skip && !text && !input.ref) throw createError({ statusCode: 400, statusMessage: "empty_guess" });
  // Seçilen öneriyi gösterirken kendi adını yazarız (istemcinin yolladığı metin değil)
  const label = skip ? "" : input.ref ? ((await poolItem(input.ref))?.name ?? text) : text;
  const res = await retry(async () => {
    const { d, rev } = await readDuel(uid, id);
    if (!playable(d)) throw createError({ statusCode: 409, statusMessage: "duel_closed" });
    const g = d.game!;
    if (d.order![g.turnIdx] !== uid) throw createError({ statusCode: 409, statusMessage: "not_your_turn" });
    if (Date.now() < g.turnAt) throw createError({ statusCode: 409, statusMessage: "round_starting" });
    const t = d.targets[g.round]!;
    const ok = !skip && ((!!input.ref && input.ref === t.ref) || nameMatches(t, text));
    const move: DuelMove = skip ? { uid, kind: "pass", at: Date.now() } : { uid, kind: "guess", text: label, ok, at: Date.now() };
    return commitMove(id, d, rev, move);
  });
  await afterMove(id, res.next, res.roundDone, res.finished);
  return summary(id, res.next, uid);
}

/** Süre dolduysa sıradaki için otomatik pas (sayfası açık herhangi bir oyuncu ister; süreyi sunucu denetler) */
export async function duelTick(uid: string, id: string): Promise<DuelSummary> {
  const res = await retry(async () => {
    const { d, rev } = await readDuel(uid, id);
    if (!playable(d)) return { d };
    const g = d.game!;
    if (Date.now() < g.turnAt + DUEL_TURN_MS) return { d };
    return { d, done: await commitMove(id, d, rev, { uid: d.order![g.turnIdx]!, kind: "timeout", at: Date.now() }) };
  });
  if (!res.done) return summary(id, res.d, uid);
  await afterMove(id, res.done.next, res.done.roundDone, res.done.finished);
  return summary(id, res.done.next, uid);
}
