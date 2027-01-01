/**
 * Rozet hesabı (sunucu). Tanımlar: app/utils/badges/badges.ts.
 *
 * - Tam tur: rank-recompute cron'unun sonunda, BADGE_EVERY_MS'de bir (tüm oyuncular).
 * - Tek oyuncu: POST /api/badges/me (panel açılınca, 10 dk sınırlı).
 *
 * Maliyet: oyuncu başına 2 sayım sorgusu (bitirdiklerim + arkadaş; 1000 kayıt = 1 okuma)
 * + registered_users / platform_connections / user_top10_lists listeleri (tur başına bir kez).
 * Sonuç Redis'te tablo olarak tutulur (kim hangi rozete sahip, nadirlik) → sayfalar veritabanına gitmez.
 */
import {
  BADGES,
  exclusiveMetric,
  computeBadges,
  parseBadgeMap,
  type BadgeBoard,
  type BadgeHolder,
  type BadgeMap,
  type BadgeMetrics,
  TIER_NAMES,
  BADGE_BY_ID,
  badgeXpFor,
  isSingle,
} from "~/utils/badges/badges";
import { quizKind, type QuizKind } from "~/utils/quiz/quizMedia";
import { cacheDel, cacheGet, cacheKeys, cacheSet } from "../../infra/cache";
import {
  docCommitChunked,
  docCount,
  docGet,
  docList,
  type WriteOp,
} from "../../infra/docStore";
import { countGameLists } from "../library/gameLists";
import { sweepLinkTokens } from "../play-fit/linkTokens";
import { quizPlayer, quizPlayers } from "../quiz/quizTotals";
import { getUser, listUsers } from "../users/privateFields";
import { apiFetch } from "../../integrations/api/apiClient";

/** Masaüstü uygulamasıyla giriş yapmış üyeler (api'deki oturumlardan; 10 dk saklanır) */
async function desktopUids(): Promise<Set<string>> {
  const key = "badges:desktop-uids:v1";
  const hit = await cacheGet<string[]>(key).catch(() => null);
  if (hit) return new Set(hit);
  const rows = await apiFetch<{ uid: string }[]>("/internal/auth/desktop-users").catch(() => null);
  if (!rows) return new Set();
  const uids = [...new Set(rows.map((r) => String(r.uid)))];
  await cacheSet(key, uids, 600).catch(() => {});
  return new Set(uids);
}

export const BADGE_BOARD_KEY = "badges:board:v1";
const BOARD_TTL_SEC = 7 * 24 * 60 * 60;
const STATE_PATH = "ops/badge_cron";
const BADGE_EVERY_MS = 2 * 60 * 60 * 1000;
/** Kurucu üye: bu tarihten önce açılan hesaplar */
const FOUNDER_BEFORE_MS = Date.parse("2027-01-01T00:00:00+03:00");
/** Hiç quiz çözmemişe davet: hesap en az bu kadar eski olsun; her oyuncuya yalnızca bir kez gider */
const QUIZ_INVITE_AFTER_MS = 24 * 60 * 60 * 1000;
export const quizInvitePath = (uid: string) => `registered_users/${uid}/notifications/quiz_invite`;
const COUNT_PARALLEL = 8;
/** Bir hesapta en fazla bu kadar rozet bildirimi */
const MAX_NOTIFY = 3;
const LONG_GAME_MIN = 100 * 60;
const SELF_MIN_GAP_MS = 10 * 60 * 1000;
const FEEDBACK = ["support_tickets", "dev_suggestions"];

const USER_FIELDS = [
  "uid",
  "displayName",
  "username",
  "photoURL",
  "avatarUrl",
  "psnAvatarUrl",
  "steamId",
  "psnAccessToken",
  "psnRefreshToken",
  "xboxAccessToken",
  "xboxRefreshToken",
  "playerRankPoints",
  "playerRankStats",
  "libraryValueTryCents",
  "discoverVisible",
  "badges",
  "badgesUpdatedAtMs",
  "quizInviteAtMs",
  "psnTrophyLevel",
  "xboxGamerscore",
  "youtubeChannelId",
  "psnAccountId",
  "psnOnlineId",
  "xboxXuid",
];

type UserRow = { uid: string; d: Record<string, any>; createTime?: string };

type Ctx = {
  /** uid → bağlı Epic/Nintendo sayısı */
  companion: Map<string, number>;
  /** uid → Top 9 listesindeki oyun sayısı */
  top10: Map<string, number>;
  /** uid → sıralama kademesi (1..4) */
  rankTier: Map<string, number>;
  /** uid → quiz toplamları */
  quiz: Map<string, QuizTotals>;
  /** uid → tek oyunda en uzun oynama (dakika) ve 100 saati geçen oyun sayısı */
  play: Map<string, { top: number; long: number }>;
  /** uid → Connector'daki oyun sayıları */
  epic: Map<string, number>;
  nintendo: Map<string, number>;
  /** uid → "Ne oynasam"da incelettiği oyun */
  fit: Map<string, number>;
  /** Uygulamaya yıldız verenler */
  rated: Set<string>;
  /** uid → yazdığı öneri + destek talebi */
  feedback: Map<string, number>;
  /** Masaüstü uygulamasıyla giriş yapanlar */
  desktop: Set<string>;
  /** uid → Piksel Avı toplamları (pixel_stats) */
  pixel: Map<string, { solved: number; wins: number }>;
  /** uid → kayıt koduyla katılan kişi sayısı */
  invited: Map<string, number>;
};

const num = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? x : 0;
};

type Doc = Record<string, any> | null | undefined;
type QuizTotals = { points: number; played: number; perfect: number; film: number; series: number; hard: number; trio: number };

/** Oyun süreleri: puan cron'unun Steam taraması + takip ölçümü (PlayStation, Xbox, Aile Paylaşımı) */
function playOf(rank: Doc, scan: Doc) {
  const min = new Map<string, number>();
  const put = (key: string, v: unknown) => min.set(key, Math.max(num(v), min.get(key) || 0));
  for (const [app, x] of Object.entries((rank?.steam || {}) as Record<string, unknown[]>)) put(`steam:${app}`, x?.[0]);
  for (const [key, x] of Object.entries((scan?.track?.snap || {}) as Record<string, unknown>)) put(key, x);
  const all = [...min.values()];
  return { top: Math.max(0, ...all), long: all.filter((m) => m >= LONG_GAME_MIN).length };
}

function quizOf(d: Doc): QuizTotals {
  const done = Object.entries((d?.last || {}) as Record<string, any>).filter(([, x]) => x?.done);
  const of = (kind: QuizKind) => done.filter(([id]) => quizKind(Number(id)) === kind).length;
  const [game, film, series] = [of("game"), of("film"), of("series")];
  return {
    points: num(d?.points),
    played: num(d?.played),
    perfect: num(d?.perfect),
    film,
    series,
    hard: done.filter(([, x]) => Number(x.l) === 3).length,
    trio: game && film && series ? 1 : 0,
  };
}
/** Ne izlesem'e harcanan jetonlar (`w…` anahtarları) analiz sayılmaz */
const fitCount = (d: Doc) => Object.keys(d?.games || {}).filter((k) => !k.startsWith("w")).length;

function profileName(d: Record<string, any>) {
  return String(d.displayName || d.username || "").trim() || "Oyuncu";
}

function rankTierFor(pos: number) {
  if (pos === 1) return 4;
  if (pos <= 3) return 3;
  if (pos <= 10) return 2;
  if (pos <= 25) return 1;
  return 0;
}

function rankTiers(users: UserRow[]) {
  const ranked = users
    .filter((u) => num(u.d.playerRankPoints) > 0 && u.d.discoverVisible !== false)
    .sort((a, b) => num(b.d.playerRankPoints) - num(a.d.playerRankPoints));
  const out = new Map<string, number>();
  ranked.forEach((u, i) => {
    const t = rankTierFor(i + 1);
    if (t) out.set(u.uid, t);
  });
  return out;
}

async function countsFor(uid: string, ) {
  const [[completed = 0, yearDone = 0], friends] = await Promise.all([
    countGameLists(uid, ["completed_games", "target_2026_games"]).catch(() => []),
    docCount(`registered_users/${uid}/social`, { field: "status", value: "accepted" }).catch(() => 0),
  ]);
  return { completed, friends, yearDone };
}

function metricsFor(u: UserRow, ctx: Ctx, counts: { completed: number; friends: number; yearDone: number }): BadgeMetrics {
  const d = u.d;
  const s = (d.playerRankStats || {}) as Record<string, unknown>;
  const connected =
    (/^\d{17}$/.test(String(d.steamId || "").trim()) ? 1 : 0) +
    (String(d.psnAccessToken || d.psnRefreshToken || "").trim() ? 1 : 0) +
    (String(d.xboxAccessToken || d.xboxRefreshToken || "").trim() ? 1 : 0) +
    (ctx.companion.get(u.uid) || 0);
  const created = u.createTime ? Date.parse(u.createTime) : NaN;
  return {
    connected,
    hours: num(s.hours),
    games: num(s.games),
    achievements: num(s.gold) + num(s.silver) + num(s.bronze),
    platinum: num(s.platinum),
    completed: counts.completed,
    libraryTry: Math.floor(num(d.libraryValueTryCents) / 100),
    friends: counts.friends,
    top10: ctx.top10.get(u.uid) || 0,
    founder: Number.isFinite(created) && created < FOUNDER_BEFORE_MS ? 1 : 0,
    rankTier: ctx.rankTier.get(u.uid) || 0,
    quizPoints: ctx.quiz.get(u.uid)?.points || 0,
    quizPlayed: ctx.quiz.get(u.uid)?.played || 0,
    quizPerfect: ctx.quiz.get(u.uid)?.perfect || 0,
    topGameHours: Math.floor((ctx.play.get(u.uid)?.top || 0) / 60),
    longGames: ctx.play.get(u.uid)?.long || 0,
    goldCount: num(s.gold),
    epicGames: ctx.epic.get(u.uid) || 0,
    nintendoGames: ctx.nintendo.get(u.uid) || 0,
    filmQuiz: ctx.quiz.get(u.uid)?.film || 0,
    seriesQuiz: ctx.quiz.get(u.uid)?.series || 0,
    hardQuiz: ctx.quiz.get(u.uid)?.hard || 0,
    quizTrio: ctx.quiz.get(u.uid)?.trio || 0,
    badgeCount: 0,
    yearDone: counts.yearDone,
    // Kayıt tarihi bilinmiyorsa (tek oyuncu hesabı) son turdaki gün sayısı korunur
    memberDays: Number.isFinite(created) ? Math.floor((Date.now() - created) / 86_400_000) : num(parseBadgeMap(d.badges).veteran?.v),
    fitRuns: ctx.fit.get(u.uid) || 0,
    rated: ctx.rated.has(u.uid) ? 1 : 0,
    feedback: ctx.feedback.get(u.uid) || 0,
    psnLevel: num(d.psnTrophyLevel),
    gamerscore: num(d.xboxGamerscore),
    youtube: String(d.youtubeChannelId || "").trim().startsWith("UC") ? 1 : 0,
    exclusive: exclusiveMetric(u.uid),
    desktop: ctx.desktop.has(u.uid) ? 1 : 0,
    pixelSolved: ctx.pixel.get(u.uid)?.solved || 0,
    duelWins: ctx.pixel.get(u.uid)?.wins || 0,
    invited: ctx.invited.get(u.uid) || 0,
  };
}

/** Bir oyuncunun hesabı → yazılacak işlemler (değişiklik yoksa boş) */
function userOps(u: UserRow, m: BadgeMetrics, now: number) {
  const prev = parseBadgeMap(u.d.badges);
  const r = computeBadges(prev, m, now);
  const ops: WriteOp[] = [];
  const same =
    JSON.stringify(prev) === JSON.stringify(r.badges) &&
    Number(u.d.badgeXp) === r.xp &&
    Number(u.d.badgesUpdatedAtMs) > 0;
  if (!same) {
    ops.push({
      type: "set",
      path: `registered_users/${u.uid}`,
      data: { badges: r.badges, badgeXp: r.xp, badgeLevel: r.level, badgesUpdatedAtMs: now },
      mask: ["badges", "badgeXp", "badgeLevel", "badgesUpdatedAtMs"],
      mustExist: true,
    });
  }
  // İlk hesapta (geçmişe dönük) bildirim yağdırma; panel "Kazandın!" özeti gösterir
  const firstRun = !(Number(u.d.badgesUpdatedAtMs) > 0);
  if (!firstRun) {
    // Yeni rozet türleri eklenince geçmişe dönük kazanılanlar yağmasın: en değerlileri bildirilir
    const worth = (g: { id: string; t: number }) => badgeXpFor(BADGE_BY_ID[g.id]!, g.t);
    for (const g of [...r.gained].sort((a, b) => worth(b) - worth(a)).slice(0, MAX_NOTIFY)) {
      const def = BADGE_BY_ID[g.id]!;
      const title = isSingle(def) ? def.name : `${def.name} · ${TIER_NAMES[g.t]}`;
      ops.push({
        type: "set",
        path: `registered_users/${u.uid}/notifications/badge_${g.id}_${g.t}`,
        data: {
          type: "badge",
          fromUid: "",
          fromName: title,
          fromPhoto: null,
          badgeId: g.id,
          tier: g.t,
          read: false,
          createdAtMs: now,
        },
      });
    }
  }
  return { ops, badges: r.badges, changed: !same };
}

/** Hiç quiz başlatmamış oyuncuya bir kerelik davet bildirimi */
export function quizInviteOps(u: { uid: string; d: Record<string, any>; createTime?: string }, hasPlayed: boolean, now: number): WriteOp[] {
  const created = u.createTime ? Date.parse(u.createTime) : NaN;
  if (hasPlayed || Number(u.d.quizInviteAtMs) > 0 || !(now - created >= QUIZ_INVITE_AFTER_MS)) return [];
  return [
    {
      type: "set",
      path: `registered_users/${u.uid}`,
      data: { quizInviteAtMs: now },
      mask: ["quizInviteAtMs"],
      mustExist: true,
    },
    {
      type: "set",
      path: quizInvitePath(u.uid),
      data: { type: "quiz_invite", fromUid: "", fromName: "npmrungame", fromPhoto: null, read: false, createdAtMs: now },
    },
  ];
}

async function avatarMap() {
  return (await cacheGet<Record<string, string>>("discover:steam-avatars:v1").catch(() => null)) || {};
}

function photoOf(d: Record<string, any>, steamAv: Record<string, string>) {
  const own = String(d.photoURL || d.avatarUrl || "").trim();
  if (own) return own;
  const sid = String(d.steamId || "").trim();
  if (sid && steamAv[sid]) return steamAv[sid]!;
  const psn = String(d.psnAvatarUrl || "").trim().replace(/^http:\/\//i, "https://");
  return psn || null;
}

function buildBoard(rows: Array<{ u: UserRow; badges: BadgeMap }>, steamAv: Record<string, string>): BadgeBoard {
  const board: BadgeBoard = { atMs: Date.now(), total: 0, badges: {} };
  for (const d of BADGES) board.badges[d.id] = { counts: d.tiers.map(() => 0), holders: [] };
  for (const { u, badges } of rows) {
    const earned = Object.entries(badges).filter(([, e]) => e.t > 0);
    if (!earned.length) continue;
    board.total += 1;
    const visible = u.d.discoverVisible !== false;
    for (const [id, e] of earned) {
      const b = board.badges[id];
      if (!b) continue;
      for (let k = 0; k < e.t && k < b.counts.length; k++) b.counts[k]! += 1;
      if (visible) {
        b.holders.push({
          uid: u.uid,
          name: profileName(u.d),
          photo: photoOf(u.d, steamAv),
          t: e.t,
          tAt: Number(e.tAt || e.at || 0),
        } satisfies BadgeHolder);
      }
    }
  }
  for (const b of Object.values(board.badges)) {
    b.holders.sort((a, z) => z.t - a.t || a.tAt - z.tAt);
  }
  return board;
}

export type BadgePassResult = {
  ok: boolean;
  skipped?: "not_due";
  users: number;
  written: number;
  notifications: number;
  errors: string[];
};

/** Tüm oyuncular için rozet turu (rank cron'u sonunda çağrılır) */
export async function runBadgePass(opts: { force?: boolean; deadline?: number } = {}): Promise<BadgePassResult> {
  const res: BadgePassResult = { ok: false, users: 0, written: 0, notifications: 0, errors: [] };
  const now = Date.now();
  const state = await docGet(STATE_PATH).catch(() => null);
  if (!opts.force && now - Number(state?.lastRunAtMs || 0) < BADGE_EVERY_MS) {
    res.ok = true;
    res.skipped = "not_due";
    return res;
  }

  const [desktop, pixelStats, joins] = await Promise.all([
    desktopUids(),
    docList("pixel_stats", ["solved", "wins"]).catch(() => []),
    docList("referral_joins", ["by"]).catch(() => []),
  ]);
  const invited = new Map<string, number>();
  for (const j of joins) invited.set(String(j.data.by), (invited.get(String(j.data.by)) || 0) + 1);
  const [usersRaw, conns, top10s, quizzes, rankScans, playScans, fits, ratings, ...feedback] = await Promise.all([
    listUsers(USER_FIELDS),
    docList("platform_connections", ["uid", "platform", "count", "played"]),
    docList("user_top10_lists", ["games"]).catch(() => []),
    quizPlayers().catch(() => null),
    docList("rank_scan_state", ["steam"]).catch(() => []),
    docList("discover_scan_state", ["track"]).catch(() => []),
    docList("play_fit", ["games", "links"]).catch(() => []),
    docList("app_ratings", ["stars"]).catch(() => []),
    ...FEEDBACK.map((c) => docList(c, ["uid"]).catch(() => [])),
  ]);
  const users: UserRow[] = usersRaw.map((r) => ({
    uid: String(r.data.uid || r.id).trim() || r.id,
    d: r.data || {},
    createTime: r.createTime,
  }));
  res.users = users.length;

  const ctx: Ctx = { companion: new Map(), top10: new Map(), rankTier: rankTiers(users), quiz: new Map(), play: new Map(), epic: new Map(), nintendo: new Map(), fit: new Map(fits.map((f) => [f.id, fitCount(f.data)])), rated: new Set(ratings.map((r) => r.id)), feedback: new Map(), desktop, pixel: new Map(pixelStats.map((p) => [p.id, { solved: num(p.data.solved), wins: num(p.data.wins) }])), invited };
  for (const { data } of feedback.flat()) ctx.feedback.set(String(data.uid), (ctx.feedback.get(String(data.uid)) || 0) + 1);
  const ranks = new Map(rankScans.map((s) => [s.id, s.data]));
  const scans = new Map(playScans.map((s) => [s.id, s.data]));
  for (const u of users) ctx.play.set(u.uid, playOf(ranks.get(u.uid), scans.get(u.uid)));
  for (const q of quizzes || []) ctx.quiz.set(q.id, quizOf(q.data));
  for (const c of conns) {
    const uid = String(c.data.uid || "");
    const plat = String(c.data.platform || "");
    if (uid && (plat === "epic" || plat === "nintendo") && Number(c.data.count || 0) > 0) {
      ctx.companion.set(uid, (ctx.companion.get(uid) || 0) + 1);
      ctx[plat].set(uid, Number(c.data.count));
    }
  }
  for (const t of top10s) {
    const g = (t.data as any)?.games;
    ctx.top10.set(t.id, Array.isArray(g) ? g.length : 0);
  }

  const rows: Array<{ u: UserRow; badges: BadgeMap }> = [];
  const ops: WriteOp[] = [];
  let next = 0;
  const deadline = opts.deadline ?? now + 25_000;
  await Promise.all(
    Array.from({ length: COUNT_PARALLEL }, async () => {
      while (next < users.length) {
        const u = users[next++]!;
        // Süre biterse kalanlar eski rozetleriyle tabloya girer, sonraki turda hesaplanır
        if (Date.now() > deadline) {
          rows.push({ u, badges: parseBadgeMap(u.d.badges) });
          continue;
        }
        try {
          const counts = await countsFor(u.uid);
          const r = userOps(u, metricsFor(u, ctx, counts), now);
          ops.push(...r.ops);
          // Quiz listesi okunamadıysa kimin çözdüğü bilinmez → davet gönderme
          if (quizzes) {
            const invite = quizInviteOps(u, ctx.quiz.has(u.uid), now);
            ops.push(...invite);
            if (invite.length) res.notifications += 1;
          }
          if (r.changed) res.written += 1;
          res.notifications += r.ops.length - (r.changed ? 1 : 0);
          rows.push({ u, badges: r.badges });
        } catch (e: any) {
          res.errors.push(`${u.uid}:${String(e?.message || e).slice(0, 60)}`);
          rows.push({ u, badges: parseBadgeMap(u.d.badges) });
        }
      }
    })
  );

  try {
    await docCommitChunked(ops, 400);
  } catch (e: any) {
    res.errors.push(`write:${String(e?.message || e).slice(0, 80)}`);
  }
  await sweepLinkTokens(users, new Map(fits.map((f) => [f.id, f.data])), ctx.epic, ctx.nintendo, new Set(conns.filter((c) => c.data.platform === "ubisoft" && num(c.data.played) > 0).map((c) => String(c.data.uid))), deadline)
    .then((r) => res.errors.push(...r.errors))
    .catch((e: any) => res.errors.push(`link:${String(e?.message || e).slice(0, 80)}`));
  const board = buildBoard(rows, await avatarMap());
  await cacheSet(BADGE_BOARD_KEY, board, BOARD_TTL_SEC).catch(() => {});
  if (res.written) await cacheDel(cacheKeys.discoverHome()).catch(() => {});
  await docCommitChunked(
    [
      {
        type: "set",
        path: STATE_PATH,
        data: { lastRunAtMs: now, lastStats: { users: res.users, written: res.written, notifications: res.notifications } },
      },
    ],
    400
  ).catch(() => {});
  res.ok = true;
  return res;
}

export type SelfBadgeResult = { ok: boolean; skipped?: "recent"; badges: BadgeMap; xp: number; level: number; gained: { id: string; t: number }[] };

/** Tek oyuncu (panelden): 10 dk'da bir; tabloyu da bu oyuncu için günceller */
export async function computeBadgesForUser(
  uid: string,
  opts: { force?: boolean } = {}
): Promise<SelfBadgeResult> {
  const d = await getUser(uid);
  if (!d) return { ok: false, badges: {}, xp: 0, level: 1, gained: [] };
  const now = Date.now();
  if (!opts.force && now - Number(d.badgesUpdatedAtMs || 0) < SELF_MIN_GAP_MS) {
    return { ok: true, skipped: "recent", badges: parseBadgeMap(d.badges), xp: Number(d.badgeXp || 0), level: Number(d.badgeLevel || 1), gained: [] };
  }

  // Kayıt tarihi: tek belge okumasında createTime gelmiyor → kurucu rozeti tam turda verilir (zaten varsa korunur)
  const [desktop, pixelStat, invitedN] = await Promise.all([
    desktopUids(),
    docGet(`pixel_stats/${uid}`).catch(() => null),
    docCount("referral_joins", { field: "by", value: uid }).catch(() => 0),
  ]);
  const [epic, nintendo, top10, quiz, rankScan, playScan, fit, rating, feedback, board] = await Promise.all([
    docGet(`platform_connections/${uid}_epic`).catch(() => null),
    docGet(`platform_connections/${uid}_nintendo`).catch(() => null),
    docGet(`user_top10_lists/${uid}`).catch(() => null),
    quizPlayer(uid).catch(() => null),
    docGet(`rank_scan_state/${uid}`).catch(() => null),
    docGet(`discover_scan_state/${uid}`).catch(() => null),
    docGet(`play_fit/${uid}`).catch(() => null),
    docGet(`app_ratings/${uid}`).catch(() => null),
    Promise.all(FEEDBACK.map((c) => docCount(c, { field: "uid", value: uid }).catch(() => 0))),
    cacheGet<BadgeBoard & { rankTier?: Record<string, number> }>(BADGE_BOARD_KEY).catch(() => null),
  ]);
  const u: UserRow = { uid, d };
  const prevTop = Number(parseBadgeMap(d.badges).top_player?.v || 0);
  const ctx: Ctx = {
    companion: new Map([[uid, (Number(epic?.count) > 0 ? 1 : 0) + (Number(nintendo?.count) > 0 ? 1 : 0)]]),
    top10: new Map([[uid, Array.isArray(top10?.games) ? top10!.games.length : 0]]),
    rankTier: new Map([[uid, prevTop]]),
    quiz: new Map([[uid, quizOf(quiz)]]),
    play: new Map([[uid, playOf(rankScan, playScan)]]),
    epic: new Map([[uid, num(epic?.count)]]),
    nintendo: new Map([[uid, num(nintendo?.count)]]),
    fit: new Map([[uid, fitCount(fit)]]),
    rated: new Set(rating ? [uid] : []),
    feedback: new Map([[uid, feedback.reduce((a, b) => a + b, 0)]]),
    desktop,
    pixel: new Map([[uid, { solved: num(pixelStat?.solved), wins: num(pixelStat?.wins) }]]),
    invited: new Map([[uid, invitedN]]),
  };
  const counts = await countsFor(uid);
  const m = metricsFor(u, ctx, counts);
  m.founder = Number(parseBadgeMap(d.badges).founder?.t || 0) > 0 ? 1 : 0;
  const prev = parseBadgeMap(d.badges);
  const r = computeBadges(prev, m, now);
  const { ops } = userOps(u, m, now);
  // userOps zaman damgasını yazmadıysa bile "en son hesap" kaydı düşsün (10 dk sınırı için)
  if (!ops.some((o) => o.path === `registered_users/${uid}`)) {
    ops.push({
      type: "set",
      path: `registered_users/${uid}`,
      data: { badgesUpdatedAtMs: now },
      mask: ["badgesUpdatedAtMs"],
      mustExist: true,
    });
  }
  await docCommitChunked(ops, 400);

  // Tabloyu bu oyuncu için güncelle
  if (board?.badges) {
    const steamAv = await avatarMap();
    let wasCounted = false;
    for (const [id, b] of Object.entries(board.badges)) {
      const old = b.holders.find((h) => h.uid === uid);
      if (old) wasCounted = true;
      const oldT = Number(prev[id]?.t || 0);
      const newT = Number(r.badges[id]?.t || 0);
      for (let k = oldT; k < newT && k < b.counts.length; k++) b.counts[k]! += 1;
      b.holders = b.holders.filter((h) => h.uid !== uid);
      if (newT > 0 && d.discoverVisible !== false) {
        b.holders.push({ uid, name: profileName(d), photo: photoOf(d, steamAv), t: newT, tAt: Number(r.badges[id]?.tAt || now) });
        b.holders.sort((a, z) => z.t - a.t || a.tAt - z.tAt);
      }
    }
    if (!wasCounted && Object.values(r.badges).some((e) => e.t > 0) && !Object.values(prev).some((e) => e.t > 0)) {
      board.total += 1;
    }
    await cacheSet(BADGE_BOARD_KEY, board, BOARD_TTL_SEC).catch(() => {});
  }
  if (r.gained.length) await cacheDel(cacheKeys.discoverHome()).catch(() => {});
  return { ok: true, badges: r.badges, xp: r.xp, level: r.level, gained: r.gained };
}
