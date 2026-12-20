/**
 * Keşfet "En İyi Oyuncular" puanı (v4, tüm zamanlar) — sunucuda arka plan yeniden hesap.
 * Oyuncunun paneli açmasını beklemeden, platform hesabı bağlı herkesin puanı
 * RANK_EVERY_MS'de bir tazelenir. Formül: app/utils/ranking/rankScore.ts (istemciyle aynı).
 *
 * Maliyet koruması:
 *  - Steam başarımı oyun başına 1 istek → oyun başı sonuç `rank_scan_state` içinde
 *    saklanır, yalnız oynama süresi değişen oyun yeniden sorulur (kota: 100k/gün).
 *  - Epic / Nintendo oyunları (oyun başı Firestore belgesi) yalnız Connector
 *    bağlantısının `generation` sayacı değişince yeniden okunur.
 *  - Eksik veri (bir platforma ulaşılamadı) → puan yazılmaz, eskisi kalır.
 */
import {
  combineRankSlices,
  companionLifetime,
  emptyRankSlice,
  psnLifetime,
  xboxLifetime,
  type RankPlatformSlice,
} from "~/utils/ranking/rankLifetime";
import { computeRankPoints, RANK_VERSION } from "~/utils/ranking/rankScore";
import { cacheDel, cacheKeys } from "../../infra/cache";
import { RANK_DIRTY_COLL } from "./rankDirty";
import { bootstrapPsnTokens, errText, psnTokenPatch } from "../discover/discoverAchievementCron";
import {
  adminConfig,
  type AdminConfig,
  firestoreAdminConfigured,
  fsCommit,
  fsGet,
  fsGetMeta,
  fsList,
  type WriteOp,
} from "../../infra/firestoreAdmin";
import { fetchPsnPlayed, fetchPsnTitles, type PsnStoredTokens } from "../../integrations/psn/psnApi";
import { steamGet } from "../../integrations/steam/steamApi";
import { fetchXboxTitleHistory, xboxSessionFromMsa } from "../../integrations/xbox/xboxApi";
import { computeLibraryValue, type LibraryValueInput } from "../library/libraryValueServer";
import { runBadgePass } from "../badges/badgeCron";

const CRON_STATE_PATH = "ops/rank_cron";
const SCAN_STATE_COLL = "rank_scan_state";

const BUDGET_MS = Math.max(
  10_000,
  Number(process.env.RANK_CRON_BUDGET_MS) || 40_000
);
const STOP_MARGIN_MS = 12_000;
const CONCURRENCY = 3;
const LOCK_MS = BUDGET_MS + 30_000;
/** Bir oyuncunun puanı en fazla bu sıklıkla yeniden hesaplanır */
const RANK_EVERY_MS = Math.max(
  15 * 60 * 1000,
  Number(process.env.RANK_EVERY_MS) || 2 * 60 * 60 * 1000
);

/** İstemcideki taramayla aynı: en çok oynanan 80 oyun, ≥ 60 dk */
const STEAM_ACH_GAMES_MAX = 80;
const STEAM_ACH_MIN_PLAY_MIN = 60;
const STEAM_ACH_PARALLEL = 4;
/** Kütüphane değeri (Keşfet "En Zengin Kütüphane") en fazla günde bir hesaplanır */
const VALUE_EVERY_MS = 24 * 60 * 60 * 1000;

function isoDurationHours(raw: unknown) {
  const m = String(raw || "").trim().match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i
  );
  if (!m) return 0;
  return Number(m[1] || 0) * 24 + Number(m[2] || 0) + Number(m[3] || 0) / 60;
}

type SteamGameState = [playtimeMin: number, unlocked: number, complete: 0 | 1];
type CompanionState = { gen: number; slice: RankPlatformSlice };
type RankScanState = {
  computedAt: number;
  steam: Record<string, SteamGameState>;
  epic: CompanionState | null;
  nintendo: CompanionState | null;
  /** Son sunucu kütüphane değeri hesabı (ms) */
  valueAt: number;
  /** Bir platformun fiyatı alınamadıysa: bu zamandan sonra değeri yeniden hesapla */
  valueRetryAt: number;
  errors: Record<string, string>;
};

export type RankCronResult = {
  ok: boolean;
  skipped?: "locked";
  eligible: number;
  due: number;
  /** Bunlardan işaretli (yeni başarım / connector) olanlar */
  dirty: number;
  computed: number;
  /** Bütçe yetmediği için sırası sonraki tura kalan */
  pending: number;
  incomplete: number;
  errors: string[];
  durationMs: number;
  /** Rozet turu (2 saatte bir; aksi halde not_due) */
  badges?: { users: number; written: number; notifications: number; skipped?: string };
};

function readState(raw: Record<string, any> | undefined): RankScanState {
  const d = raw || {};
  const comp = (v: any): CompanionState | null =>
    v && typeof v === "object" && v.slice ? { gen: Number(v.gen) || 0, slice: v.slice } : null;
  return {
    computedAt: Number(d.computedAt) || 0,
    steam: d.steam && typeof d.steam === "object" ? d.steam : {},
    epic: comp(d.epic),
    nintendo: comp(d.nintendo),
    valueAt: Number(d.valueAt) || 0,
    valueRetryAt: Number(d.valueRetryAt) || 0,
    errors: {},
  };
}

// ---------------------------------------------------------------- Steam

type OwnedRes = {
  response?: { games?: Array<{ appid?: number; playtime_forever?: number }> };
};
type AchRes = {
  playerstats?: { success?: boolean; achievements?: Array<{ achieved: number }> };
};

async function steamSlice(
  steamId: string,
  prev: Record<string, SteamGameState>
): Promise<{
  slice: RankPlatformSlice;
  games: Record<string, SteamGameState>;
  owned: Array<{ appid: number; playtimeMin: number }>;
}> {
  const owned = await steamGet<OwnedRes>("/IPlayerService/GetOwnedGames/v0001/", {
    steamid: steamId,
    include_played_free_games: 1,
  });
  const ownedList = (owned.response?.games || [])
    .filter((g) => Number(g.appid) > 0)
    .map((g) => ({ appid: Number(g.appid), playtimeMin: Number(g.playtime_forever || 0) }));
  const played = (owned.response?.games || []).filter(
    (g) => Number(g.appid) > 0 && Number(g.playtime_forever || 0) > 0
  );
  const slice = emptyRankSlice();
  slice.games = played.length;
  slice.hours = played.reduce((s, g) => s + Number(g.playtime_forever || 0), 0) / 60;

  const candidates = played
    .filter((g) => Number(g.playtime_forever || 0) >= STEAM_ACH_MIN_PLAY_MIN)
    .sort((a, b) => Number(b.playtime_forever || 0) - Number(a.playtime_forever || 0))
    .slice(0, STEAM_ACH_GAMES_MAX);

  const games: Record<string, SteamGameState> = {};
  const toScan: Array<{ id: string; pt: number }> = [];
  for (const g of candidates) {
    const id = String(g.appid);
    const pt = Number(g.playtime_forever || 0);
    const p = prev[id];
    // Oynama süresi değişmediyse başarımlar da değişmemiştir
    if (Array.isArray(p) && p[0] === pt) games[id] = p;
    else toScan.push({ id, pt });
  }

  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(STEAM_ACH_PARALLEL, toScan.length) }, async () => {
      while (i < toScan.length) {
        const { id, pt } = toScan[i++]!;
        // Ağ hatası fırlatır → tüm Steam dilimi eksik sayılır (puan yazılmaz)
        const res = await steamGet<AchRes>("/ISteamUserStats/GetPlayerAchievements/v0001/", {
          steamid: steamId,
          appid: id,
        }).catch((e: any) => {
          // 400/403: oyunda başarım yok veya gizli → hata değil
          const st = Number(e?.statusCode || e?.response?.status || 0);
          if (st === 400 || st === 403) return null;
          throw e;
        });
        const list = res?.playerstats?.success === false ? [] : res?.playerstats?.achievements || [];
        const unlocked = list.filter((a) => a.achieved === 1).length;
        games[id] = [pt, unlocked, list.length > 0 && unlocked === list.length ? 1 : 0];
      }
    })
  );

  for (const st of Object.values(games)) {
    slice.bronze += st[1];
    slice.platinum += st[2];
  }
  return { slice, games, owned: ownedList };
}

// ---------------------------------------------------------------- PSN / Xbox

async function psnSlice(d: Record<string, any>) {
  const tokenPatch: Record<string, unknown> = {};
  const boot = await bootstrapPsnTokens(
    String(d.psnAccessToken || "").trim(),
    String(d.psnRefreshToken || "").trim() || null,
    d.psnTokenExpiresAt != null ? Number(d.psnTokenExpiresAt) : null
  );
  if (!boot) return { slice: emptyRankSlice(), tokenPatch };
  let tokens: PsnStoredTokens = boot.tokens;
  if (boot.bootstrapped) psnTokenPatch(tokens, tokenPatch);

  const titles = await fetchPsnTitles(tokens, { limit: 800 });
  if (titles.refreshed) {
    tokens = { ...tokens, ...titles.refreshed };
    psnTokenPatch(titles.refreshed, tokenPatch);
  }
  const played: Array<{ name?: string; playDuration?: string | null }> = [];
  for (let offset = 0; offset < 1000; offset += 200) {
    const res = await fetchPsnPlayed(tokens, { limit: 200, offset });
    if (res.refreshed) {
      tokens = { ...tokens, ...res.refreshed };
      psnTokenPatch(res.refreshed, tokenPatch);
    }
    const page = res.data?.titles || [];
    played.push(...page);
    if (page.length < 200) break;
  }
  const trophyTitles = titles.data?.titles || [];
  // Oyun geçmişi gizliyse (played boş) kupa listesindeki oyunlarla değer hesaplanır
  const names = played.length
    ? played.map((t) => ({ name: String(t.name || ""), weight: isoDurationHours(t.playDuration) }))
    : trophyTitles.map((t) => ({ name: String(t.name || ""), weight: Number(t.progress || 0) }));
  return {
    slice: psnLifetime(trophyTitles, played),
    tokenPatch,
    names,
  };
}

async function xboxSlice(d: Record<string, any>) {
  const tokenPatch: Record<string, unknown> = {};
  const bundle = await xboxSessionFromMsa({
    accessToken: String(d.xboxAccessToken || "").trim(),
    refreshToken: String(d.xboxRefreshToken || "").trim() || null,
    expiresAt: d.xboxTokenExpiresAt != null ? Number(d.xboxTokenExpiresAt) : null,
  });
  if (bundle.refreshed) {
    tokenPatch.xboxAccessToken = bundle.refreshed.accessToken;
    if (bundle.refreshed.refreshToken != null) {
      tokenPatch.xboxRefreshToken = bundle.refreshed.refreshToken;
    }
    tokenPatch.xboxTokenExpiresAt = bundle.refreshed.expiresAt;
  }
  const titles = await fetchXboxTitleHistory(bundle.session, 200);
  return {
    slice: xboxLifetime(titles),
    tokenPatch,
    names: titles.map((t) => ({
      name: String(t.name || ""),
      weight: Number(t.minutesPlayed) || 0,
    })),
  };
}

// ---------------------------------------------------------------- Epic / Nintendo

async function companionSlice(
  uid: string,
  platform: "epic" | "nintendo",
  gen: number,
  prev: CompanionState | null,
  cfg: AdminConfig
): Promise<CompanionState> {
  if (prev && prev.gen === gen) return prev;
  const docs = await fsList(
    `user_platform_games/${uid}/${platform}`,
    ["playtimeSeconds", "achievements.state", "achievements.total", "achievements.unlocked"],
    cfg
  );
  return { gen, slice: companionLifetime(docs.map((x) => x.data as any)) };
}

// ---------------------------------------------------------------- kilit

async function acquireLock(cfg: AdminConfig, now: number) {
  const meta = await fsGetMeta(CRON_STATE_PATH, cfg);
  if (meta && Number(meta.data.lockUntil || 0) > now) return false;
  try {
    await fsCommit(
      [
        {
          type: "set",
          path: CRON_STATE_PATH,
          data: { lockUntil: now + LOCK_MS },
          updateMask: ["lockUntil"],
          ...(meta ? { ifUpdateTime: meta.updateTime } : { mustNotExist: true }),
        },
      ],
      cfg
    );
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- tek oyuncu

type Job = {
  uid: string;
  d: Record<string, any>;
  state: RankScanState;
  steamId: string | null;
  psn: boolean;
  xbox: boolean;
  epicGen: number | null;
  nintendoGen: number | null;
};

const USER_RANK_FIELDS = [
  "uid",
  "steamId",
  "psnAccessToken",
  "psnRefreshToken",
  "psnTokenExpiresAt",
  "xboxAccessToken",
  "xboxRefreshToken",
  "xboxTokenExpiresAt",
  "playerRankPoints",
  "playerRankUpdatedAtMs",
  "playerRankVersion",
  "libraryValueUpdatedAtMs",
  "libraryValueParts",
];

function buildJob(
  uid: string,
  d: Record<string, any>,
  stateRaw: Record<string, any> | undefined,
  epicGen: number | null,
  nintendoGen: number | null
): Job | null {
  const steamId = String(d.steamId || "").trim();
  const job: Job = {
    uid,
    d,
    state: readState(stateRaw),
    steamId: /^\d{17}$/.test(steamId) ? steamId : null,
    psn: !!String(d.psnAccessToken || d.psnRefreshToken || "").trim(),
    xbox: !!String(d.xboxAccessToken || d.xboxRefreshToken || "").trim(),
    epicGen,
    nintendoGen,
  };
  const any =
    job.steamId || job.psn || job.xbox || job.epicGen != null || job.nintendoGen != null;
  return any ? job : null;
}

type JobResult = {
  /** Yazılan puan; eksik veri / 0 puan → null (eskisi kalır) */
  points: number | null;
  incomplete: boolean;
  /** Kütüphane değeri yazıldı mı */
  valueWritten: boolean;
  errors: string[];
};

/** Bir oyuncunun tüm zamanlar puanını hesaplar ve (tam veriyse) yazar */
async function computeJob(j: Job, cfg: AdminConfig): Promise<JobResult> {
  const now = Date.now();
  const errors: string[] = [];
  const st: RankScanState = { ...j.state, computedAt: now, errors: {} };
  const slices: RankPlatformSlice[] = [];
  const tokenPatch: Record<string, unknown> = {};
  let incomplete = false;
  // Panel de (Özet açılınca) yazıyor; ikisinden en yenisi 24 saati geçtiyse hesapla.
  // Bağlı PSN / Xbox değeri eksikse (fiyat alınamamış, oyun geçmişi gizliydi) 6 saatte bir yeniden dene.
  const lastValueAt = Math.max(j.state.valueAt, Number(j.d.libraryValueUpdatedAtMs || 0));
  const parts = (j.d.libraryValueParts || {}) as Record<string, number>;
  const missingPart = (j.psn && !(Number(parts.psn) > 0)) || (j.xbox && !(Number(parts.xbox) > 0));
  const valueDue =
    now - lastValueAt >= VALUE_EVERY_MS ||
    (j.state.valueRetryAt > 0 && now >= j.state.valueRetryAt) ||
    (missingPart && now - lastValueAt >= 6 * 60 * 60 * 1000);
  const valueInput: LibraryValueInput = {};

  const tasks: Array<[string, () => Promise<void>]> = [];
  if (j.steamId) {
    const sid = j.steamId;
    tasks.push(["steam", async () => {
      const r = await steamSlice(sid, j.state.steam);
      st.steam = r.games;
      valueInput.steam = r.owned;
      slices.push(r.slice);
    }]);
  }
  if (j.psn) {
    tasks.push(["psn", async () => {
      const r = await psnSlice(j.d);
      Object.assign(tokenPatch, r.tokenPatch);
      valueInput.psn = r.names;
      slices.push(r.slice);
    }]);
  }
  if (j.xbox) {
    tasks.push(["xbox", async () => {
      const r = await xboxSlice(j.d);
      Object.assign(tokenPatch, r.tokenPatch);
      valueInput.xbox = r.names;
      slices.push(r.slice);
    }]);
  }
  for (const plat of ["epic", "nintendo"] as const) {
    const gen = plat === "epic" ? j.epicGen : j.nintendoGen;
    if (gen == null) continue;
    tasks.push([plat, async () => {
      const r = await companionSlice(j.uid, plat, gen, j.state[plat], cfg);
      st[plat] = r;
      slices.push(r.slice);
      if (plat === "epic" && valueDue) {
        const docs = await fsList(`user_platform_games/${j.uid}/epic`, ["title", "playtimeSeconds"], cfg);
        valueInput.epic = docs.map((x) => ({
          name: String((x.data as any)?.title || ""),
          weight: Number((x.data as any)?.playtimeSeconds) || 0,
        }));
      }
    }]);
  }

  // Quiz puanı okunamazsa tüm hesap durmasın, son bilinen değer kalsın
  const quiz = fsGet(`quiz_players/${j.uid}`, cfg)
    .then((q) => Number(q?.points) || 0)
    .catch(() => Number(j.d.playerRankStats?.quiz) || 0);
  const settled = await Promise.allSettled(tasks.map(([, fn]) => fn()));
  settled.forEach((s, i) => {
    if (s.status === "rejected") {
      incomplete = true;
      const plat = tasks[i]![0];
      st.errors[plat] = errText(s.reason);
      errors.push(`${plat}:${j.uid}:${st.errors[plat]}`);
    }
  });

  const userPatch: Record<string, unknown> = { ...tokenPatch };
  let points: number | null = null;
  if (!incomplete) {
    const stats = { ...combineRankSlices(slices), quiz: await quiz };
    const p = computeRankPoints(stats);
    if (p > 0) {
      points = p;
      Object.assign(userPatch, {
        playerRankPoints: p,
        playerRankVersion: RANK_VERSION,
        playerRankYear: new Date(now).getFullYear(),
        playerRankStats: stats,
        playerRankUpdatedAtMs: now,
      });
    }
  }

  // Kütüphane değeri: tüm platform verisi geldiyse; hata puanı etkilemez
  let valueWritten = false;
  if (valueDue && !incomplete) {
    try {
      const v = await computeLibraryValue(valueInput);
      // Bir platformun fiyatı alınamadıysa 24 saat beklemeden ~1 saat sonra yeniden dene
      st.valueAt = now;
      st.valueRetryAt = v.retry ? now + 60 * 60 * 1000 : 0;
      if (v.total > 0) {
        Object.assign(userPatch, {
          libraryValueTryCents: v.total,
          libraryValueParts: v.parts,
          libraryValueUpdatedAtMs: now,
        });
        valueWritten = true;
      }
    } catch (e: any) {
      errors.push(`value:${j.uid}:${errText(e)}`);
    }
  }

  const ops: WriteOp[] = [];
  const mask = Object.keys(userPatch);
  if (mask.length) {
    ops.push({
      type: "set",
      path: `registered_users/${j.uid}`,
      data: userPatch,
      updateMask: mask,
      mustExist: true,
    });
  }
  ops.push({ type: "set", path: `${SCAN_STATE_COLL}/${j.uid}`, data: st });
  try {
    await fsCommit(ops, cfg);
  } catch (e: any) {
    errors.push(`write:${j.uid}:${errText(e)}`);
    points = null;
    valueWritten = false;
  }
  return { points, incomplete, valueWritten, errors };
}

// ---------------------------------------------------------------- kendi puanı

/** Aynı oyuncu panelden en fazla bu sıklıkla sunucuya hesaplatabilir */
const SELF_MIN_GAP_MS = 10 * 60 * 1000;

export type SelfRankResult = {
  ok: boolean;
  skipped?: "no_platforms" | "recent";
  points: number | null;
  incomplete: boolean;
};

/**
 * Panelden "puanımı şimdi hesapla": tarayıcı 50+ istek atmak yerine
 * cron'la aynı hesabı sunucuda tek oyuncu için çalıştırır. Steam oyun
 * sonuçları `rank_scan_state`te saklandığı için tekrar hesap ucuzdur.
 */
export async function computeRankForUser(uid: string): Promise<SelfRankResult> {
  const cfg = adminConfig();
  const [d, stateRaw, epic, nintendo] = await Promise.all([
    fsGet(`registered_users/${uid}`, cfg),
    fsGet(`${SCAN_STATE_COLL}/${uid}`, cfg),
    fsGet(`platform_connections/${uid}_epic`, cfg),
    fsGet(`platform_connections/${uid}_nintendo`, cfg),
  ]);
  const current = Number(d?.playerRankPoints) > 0 ? Number(d!.playerRankPoints) : null;
  if (!d) return { ok: true, skipped: "no_platforms", points: null, incomplete: false };

  const gen = (c: Record<string, any> | null) =>
    c && Number(c.count || 0) > 0 ? Number(c.generation || 0) : null;
  const job = buildJob(uid, d, stateRaw || undefined, gen(epic), gen(nintendo));
  if (!job) return { ok: true, skipped: "no_platforms", points: current, incomplete: false };

  const now = Date.now();
  const lastSelf =
    Number(d.playerRankVersion || 0) >= RANK_VERSION ? Number(d.playerRankUpdatedAtMs || 0) : 0;
  if (now - Math.max(job.state.computedAt, lastSelf) < SELF_MIN_GAP_MS) {
    return { ok: true, skipped: "recent", points: current, incomplete: false };
  }

  const r = await computeJob(job, cfg);
  if (r.errors.length) {
    console.warn("[rank/me]", r.errors.slice(0, 3).join(" | ").slice(0, 300));
  }
  if (r.points != null || r.valueWritten) {
    await cacheDel(cacheKeys.discoverHome()).catch(() => {});
  }
  return { ok: true, points: r.points ?? current, incomplete: r.incomplete };
}

// ---------------------------------------------------------------- ana akış

export async function runRankRecomputeCron(): Promise<RankCronResult> {
  const started = Date.now();
  const deadline = started + BUDGET_MS;
  const errors: string[] = [];
  const result: RankCronResult = {
    ok: false,
    eligible: 0,
    due: 0,
    dirty: 0,
    computed: 0,
    pending: 0,
    incomplete: 0,
    errors,
    durationMs: 0,
  };
  const finish = () => {
    result.errors = errors.slice(0, 20);
    result.durationMs = Date.now() - started;
    return result;
  };

  if (!firestoreAdminConfigured()) {
    errors.push("firestore_admin_not_configured");
    return finish();
  }
  const cfg = adminConfig();
  if (!(await acquireLock(cfg, started))) {
    result.ok = true;
    result.skipped = "locked";
    return finish();
  }

  const [users, states, conns, dirty] = await Promise.all([
    fsList("registered_users", USER_RANK_FIELDS, cfg),
    fsList(SCAN_STATE_COLL, [], cfg),
    fsList("platform_connections", ["uid", "platform", "generation", "count"], cfg),
    fsList(RANK_DIRTY_COLL, ["atMs"], cfg).catch(() => []),
  ]);
  const stateById = new Map(states.map((s) => [s.id, s.data]));
  /** uid → son "puan değişmiş olabilir" işareti (yeni başarım / connector verisi) */
  const dirtyAt = new Map(dirty.map((r) => [r.id, Number(r.data.atMs || 0)]));
  const isDirty = (j: Job) => (dirtyAt.get(j.uid) || 0) > j.state.computedAt;
  const connGen = new Map<string, number>();
  for (const c of conns) {
    const uid = String(c.data.uid || "");
    const plat = String(c.data.platform || "");
    if (uid && (plat === "epic" || plat === "nintendo") && Number(c.data.count || 0) > 0) {
      connGen.set(`${uid}_${plat}`, Number(c.data.generation || 0));
    }
  }

  const jobs: Job[] = [];
  for (const u of users) {
    const d = u.data || {};
    const uid = String(d.uid || u.id).trim() || u.id;
    const job = buildJob(
      uid,
      d,
      stateById.get(uid),
      connGen.get(`${uid}_epic`) ?? null,
      connGen.get(`${uid}_nintendo`) ?? null
    );
    if (job) jobs.push(job);
  }
  result.eligible = jobs.length;

  // Sırası gelenler: son sunucu hesabından RANK_EVERY_MS geçmiş ve oyuncu da
  // kendi panelinden yakın zamanda (aynı sürümle) hesaplamamış
  // İşaretliler (yeni başarım / connector verisi) bu kurallara takılmaz ve önce gelir.
  const due = jobs
    .filter(
      (j) =>
        isDirty(j) ||
        (started - j.state.computedAt >= RANK_EVERY_MS &&
          !(
            Number(j.d.playerRankVersion || 0) >= RANK_VERSION &&
            started - Number(j.d.playerRankUpdatedAtMs || 0) < RANK_EVERY_MS
          ))
    )
    .sort(
      (a, b) =>
        Number(isDirty(b)) - Number(isDirty(a)) ||
        a.state.computedAt - b.state.computedAt
    );
  result.due = due.length;
  result.dirty = due.filter(isDirty).length;

  let changed = false;
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, due.length) }, async () => {
      while (next < due.length && Date.now() < deadline - STOP_MARGIN_MS) {
        const j = due[next++]!;
        const r = await computeJob(j, cfg);
        errors.push(...r.errors);
        if (r.incomplete) result.incomplete += 1;
        if (r.points != null) {
          result.computed += 1;
          changed = true;
        }
        if (r.valueWritten) changed = true;
      }
    })
  );

  result.pending = Math.max(0, due.length - next);
  result.ok = true;
  if (changed) {
    await cacheDel(cacheKeys.discoverHome()).catch((e: any) =>
      errors.push(`cache:${errText(e)}`)
    );
  }
  // Rozetler: puanlar yazıldıktan sonra (aynı kilit altında, kalan süreyle)
  if (Date.now() < deadline - 3_000) {
    try {
      const b = await runBadgePass(cfg, { deadline });
      result.badges = { users: b.users, written: b.written, notifications: b.notifications, skipped: b.skipped };
      errors.push(...b.errors.slice(0, 3).map((e) => `badge:${e}`));
    } catch (e: any) {
      errors.push(`badge:${errText(e)}`);
    }
  }
  finish();
  try {
    await fsCommit(
      [
        {
          type: "set",
          path: CRON_STATE_PATH,
          data: {
            lockUntil: 0,
            lastRunAt: new Date().toISOString(),
            lastStats: {
              eligible: result.eligible,
              due: result.due,
              computed: result.computed,
              pending: result.pending,
              incomplete: result.incomplete,
              durationMs: result.durationMs,
            },
            lastErrors: result.errors.slice(0, 10),
          },
          updateMask: ["lockUntil", "lastRunAt", "lastStats", "lastErrors"],
        },
      ],
      cfg
    );
  } catch (e: any) {
    errors.push(`state:${errText(e)}`);
  }
  return result;
}
