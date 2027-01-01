/**
 * Keşfet Akış — arka plan başarım taraması (v2: "değişen önce").
 *
 * Dış zamanlayıcı (Upstash QStash, ~5 dk) her çalıştırmada:
 *  1. Kilit alır (aynı anda tek çalışma; QStash tekrar denese bile çift tarama yok).
 *  2. Platformu bağlı oyuncuları "en uzun süredir yoklanmayan önce" sıralar.
 *  3. Süre bütçesi içinde CONCURRENCY paralel işçiyle her oyuncuya:
 *     - Ucuz yoklama: platform başına 1 istek (Steam recent / PSN trophyTitles /
 *       Xbox titleHistory). Başlık bazlı parmak izi çıkarılır.
 *     - Derin tarama yalnız parmak izi değişen başlıklarda (yeni başarım olabilecek yer).
 *       Steam'de şu an oynanan oyun her turda derin taranır (oynama süresi oturum
 *       bitene kadar güncellenmeyebilir).
 *     - Yedek: DEEP_EVERY_MS geçtiyse pencere içindeki tüm başlıklar derin taranır.
 *  4. recentAchievements + token yenilemesi + tarama durumu tek commit'te yazılır.
 *  5. Yeni başarım yazıldıysa Keşfet cache'i temizlenir.
 *
 * Tarama durumu `discover_scan_state/{uid}` koleksiyonunda (istemci okuyamaz).
 */
import { listFinale, psnEarned, steamFinale, xboxEarned } from "../achievements/finaleAchievement";
import { notifyNewMembers } from "../auth/signupMail";
import { FEED_ACH_MAX_AGE_MS, type PsnTrophyType } from "~/utils/games/lastAchievement";
import { cacheDel, cacheGet, cacheKeys, cacheSet } from "../../infra/cache";
import {
  type AchRow,
  existingAchievements,
  mergeAchievements,
  withinFeedWindow,
} from "./discoverAchievements";
import {
  docCommit,
  docGetMeta,
  docList,
  type WriteOp,
} from "../../infra/docStore";
import { commitUser, listUsers } from "../users/privateFields";
import { exchangeRefreshTokenForAuthTokens } from "psn-api";
import { normName } from "~/utils/games/completion";
import {
  fetchPsnPlayed,
  fetchPsnTitleTrophies,
  fetchPsnTitles,
  type PsnStoredTokens,
} from "../../integrations/psn/psnApi";
import {
  importTitles,
  type PlayedTitle,
  readTrackState,
  tempoChunks,
  TRACK_EVERY_MS,
  type TrackState,
  trackUserPlay,
} from "../library/playTracking";
import { readTempo, recordTempo, type TempoState } from "~/utils/games/playTempo";
import { resolveSteamAchievementIcon } from "../../integrations/steam/steamAchievementIcon";
import { nextPresence, type LiveCheck } from "~/utils/social/livePresence";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import { rankDirtyOp } from "../ranking/rankDirty";
import { type LiveNotifyResult, runLiveFriendNotify } from "../friends/liveFriendNotify";
import { requireSteamApiKey, steamGet, steamHeaderUrl } from "../../integrations/steam/steamApi";
import {
  fetchXboxAchievements,
  fetchXboxPresence,
  fetchXboxTitleHistory,
  xboxSessionFromMsa,
} from "../../integrations/xbox/xboxApi";

const CRON_STATE_PATH = "ops/discover_ach_cron";
const SCAN_STATE_COLL = "discover_scan_state";

/** Bir çalıştırmanın toplam süre bütçesi (Vercel Hobby: fonksiyon ≤ 60 sn) */
const BUDGET_MS = Math.max(
  10_000,
  Number(process.env.DISCOVER_CRON_BUDGET_MS) || 40_000
);
/** Bu kadar süre kalmadıysa yeni oyuncuya başlanmaz (derin tarama sığsın) */
const STOP_MARGIN_MS = 12_000;
const CONCURRENCY = 4;
/** Aynı oyuncu bu süreden sık yoklanmaz (çift tetiklemeye karşı) */
const PROBE_MIN_INTERVAL_MS = 3 * 60 * 1000;
/** Yedek tam derin tarama aralığı */
const DEEP_EVERY_MS = 6 * 60 * 60 * 1000;
const LOCK_MS = BUDGET_MS + 30_000;

const STEAM_GAMES_PER_USER = 5;
const PSN_PROBE_LIMIT = 10;
const XBOX_PROBE_LIMIT = 10;
/** Tek oyuncuda tek platform için derin taranacak en fazla başlık */
const DEEP_TITLES_MAX = 6;
/** Bitiş başarımı ilk kez sorulurken beklenecek en uzun süre */
const FINALE_ASK_MS = 10_000;
const STEAM_SCHEMA_TTL_SEC = 24 * 60 * 60;

type Plat = "steam" | "psn" | "xbox";
type Fingerprint = Record<string, string>;

type ScanState = {
  probeAt: number;
  deepAt: number;
  fp: Partial<Record<Plat, Fingerprint>>;
  errors: Partial<Record<Plat, string>>;
  errorAt: number | null;
  /** Otomatik oyun takibi ölçümü (playTracking) */
  track?: TrackState | null;
  /** Oyun temposu (playTempo): takip turlarında güncellenir */
  tempo?: TempoState | null;
};

export type DiscoverAchCronResult = {
  ok: boolean;
  skipped?: "locked";
  eligible: number;
  probed: number;
  /** Bütçe yetmediği için bu turda sırası gelmeyen oyuncu */
  pending: number;
  deepTitles: number;
  newAchievements: number;
  usersUpdated: number;
  platformErrors: number;
  /** Otomatik takip: bakılan oyuncu, eklenen ve bitirilen oyun */
  tracked?: number;
  autoAdded?: number;
  autoCompleted?: number;
  /** Arkadaş canlı oyuna girdi bildirimleri */
  live?: LiveNotifyResult;
  errors: string[];
  durationMs: number;
};

type PlatformScan = {
  rows: AchRow[];
  fp: Fingerprint;
  deepTitles: number;
  /** registered_users'a yazılacak token alanları */
  tokenPatch: Record<string, unknown>;
  /** Oyun takibi için oynama süreleri (yalnızca takip turunda / zaten çekilen veriden) */
  played?: PlayedTitle[];
  /** Steam: son 2 haftanın toplam oynaması (dakika) */
  steam2w?: number;
  /** PSN / Xbox: şu an oyunda mı */
  live?: LiveCheck;
};

// ---------------------------------------------------------------- yardımcılar

export function errText(e: any) {
  const code = e?.statusCode || e?.response?.status || e?.code || "";
  const msg = String(e?.statusMessage || e?.message || "fail").slice(0, 120);
  return code ? `${code} ${msg}` : msg;
}

function readState(raw: Record<string, any> | undefined): ScanState {
  const d = raw || {};
  return {
    probeAt: Number(d.probeAt) || 0,
    deepAt: Number(d.deepAt) || 0,
    fp: d.fp && typeof d.fp === "object" ? d.fp : {},
    errors: d.errors && typeof d.errors === "object" ? d.errors : {},
    errorAt: d.errorAt != null ? Number(d.errorAt) : null,
    track: readTrackState(d.track),
    tempo: readTempo(d.tempo),
  };
}

/** PSN süre biçimi: PT12H34M56S / P1DT2H → dakika */
function isoMinutes(raw: unknown): number | null {
  const m = String(raw || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!m) return null;
  return Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0) + Math.round(Number(m[4] || 0) / 60);
}
const isoMs = (raw: unknown) => {
  const t = Date.parse(String(raw || ""));
  return Number.isFinite(t) ? t : null;
};

/** Parmak izi değişen (veya yeni) başlıklar; forceAll → hepsi */
function changedIds(
  next: Fingerprint,
  prev: Fingerprint | undefined,
  forceAll: boolean
) {
  return Object.keys(next).filter(
    (id) => forceAll || !prev || prev[id] !== next[id]
  );
}

async function runPool<T>(
  items: T[],
  n: number,
  shouldStop: () => boolean,
  fn: (item: T) => Promise<void>
) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !shouldStop()) {
      const item = items[i++]!;
      await fn(item);
    }
  });
  await Promise.all(workers);
}

// ---------------------------------------------------------------- Steam

type SteamRecentRes = {
  response?: {
    games?: Array<{ appid?: number; name?: string; playtime_forever?: number; playtime_2weeks?: number }>;
  };
};
type SteamSummariesRes = {
  response?: {
    players?: Array<{ steamid?: string; gameid?: string; gameextrainfo?: string }>;
  };
};
type SteamAchRes = {
  playerstats?: {
    gameName?: string;
    success?: boolean;
    achievements?: Array<{ apiname: string; achieved: number; unlocktime: number }>;
  };
};
type SteamSchemaGame = {
  gameName?: string;
  availableGameStats?: {
    achievements?: Array<{
      name: string;
      displayName?: string;
      description?: string;
      icon?: string;
    }>;
  };
};

/** Tek istekte 100 oyuncunun "şu an oynuyor" bilgisi */
async function steamNowPlaying(steamIds: string[]) {
  const out = new Map<string, { appId: number; name: string }>();
  for (let i = 0; i < steamIds.length; i += 100) {
    const chunk = steamIds.slice(i, i + 100);
    try {
      const res = await steamGet<SteamSummariesRes>(
        "/ISteamUser/GetPlayerSummaries/v0002/",
        { steamids: chunk.join(",") }
      );
      for (const p of res.response?.players || []) {
        const appId = Number(p.gameid || 0);
        if (p.steamid && appId > 0) {
          out.set(p.steamid, {
            appId,
            name: String(p.gameextrainfo || "").trim() || "Steam",
          });
        }
      }
    } catch {
      /* özet alınamazsa normal yoklama yine çalışır */
    }
  }
  return out;
}

async function steamSchema(appId: number): Promise<SteamSchemaGame | null> {
  const key = `steam:schema:${appId}:tr`;
  const hit = await cacheGet<SteamSchemaGame>(key).catch(() => null);
  if (hit) return hit;
  const res = await $fetch<{ game?: SteamSchemaGame }>(
    "https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/",
    {
      params: { key: requireSteamApiKey(), appid: appId, l: "turkish" },
      timeout: 10_000,
    }
  ).catch(() => null);
  const game = res?.game || null;
  if (game) await cacheSet(key, game, STEAM_SCHEMA_TTL_SEC).catch(() => {});
  return game;
}

async function steamDeepGame(
  steamId: string,
  g: { appId: number; name: string },
  now: number
): Promise<AchRow[]> {
  const player = await steamGet<SteamAchRes>(
    "/ISteamUserStats/GetPlayerAchievements/v0001/",
    { steamid: steamId, appid: g.appId, l: "turkish" }
  ).catch(() => null);
  const stats = player?.playerstats;
  if (!stats || stats.success === false) return [];
  const raw = stats.achievements || [];
  const fresh = raw.filter(
    (a) => a.achieved === 1 && a.unlocktime && withinFeedWindow(a.unlocktime * 1000, now)
  );
  if (!fresh.length) return [];

  const total = raw.length;
  const unlocked = raw.filter((a) => a.achieved === 1).length;
  const completionPct = total ? Math.round((unlocked / total) * 100) : 0;
  const schema = await steamSchema(g.appId);
  const schemaMap = new Map(
    (schema?.availableGameStats?.achievements || []).map((a) => [a.name, a])
  );
  const gameName = stats.gameName || schema?.gameName || g.name;
  const cover = steamHeaderUrl(g.appId);

  return fresh.map((a) => {
    const ms = Number(a.unlocktime) * 1000;
    const meta = schemaMap.get(a.apiname);
    return {
      platform: "steam" as const,
      name: String(meta?.displayName || a.apiname).trim(),
      description: String(meta?.description || "").trim() || null,
      icon: resolveSteamAchievementIcon(g.appId, meta?.icon) || cover,
      gameName,
      gameId: String(g.appId),
      unlockedAt: new Date(ms).toISOString(),
      updatedAt: new Date(now).toISOString(),
      unlocked: total ? unlocked : null,
      total: total || null,
      completionPct: total ? completionPct : null,
      gameIcon: cover,
      ms,
    };
  });
}

async function scanSteam(
  steamId: string,
  prev: Fingerprint | undefined,
  forceAll: boolean,
  playing: { appId: number; name: string } | undefined,
  now: number
): Promise<PlatformScan> {
  const recent = await steamGet<SteamRecentRes>(
    "/IPlayerService/GetRecentlyPlayedGames/v0001/",
    { steamid: steamId, count: STEAM_GAMES_PER_USER }
  );
  const steam2w = (recent.response?.games || []).reduce((a, g) => a + Math.max(0, Number(g.playtime_2weeks) || 0), 0);
  const games = (recent.response?.games || [])
    .map((g) => ({
      appId: Number(g.appid || 0),
      name: String(g.name || "").trim() || "Steam",
      playtime: Number(g.playtime_forever || 0),
    }))
    .filter((g) => g.appId > 0)
    .slice(0, STEAM_GAMES_PER_USER);

  const fp: Fingerprint = {};
  for (const g of games) fp[String(g.appId)] = String(g.playtime);

  const targets = new Map<number, { appId: number; name: string }>();
  if (playing) targets.set(playing.appId, playing);
  for (const id of changedIds(fp, prev, forceAll)) {
    const g = games.find((x) => String(x.appId) === id);
    if (g) targets.set(g.appId, g);
  }

  const rows: AchRow[] = [];
  const list = [...targets.values()].slice(0, DEEP_TITLES_MAX);
  for (const g of list) {
    rows.push(...(await steamDeepGame(steamId, g, now).catch(() => [])));
  }
  const played: PlayedTitle[] = games.map((g) => ({
    platform: "steam",
    name: g.name,
    appId: g.appId,
    minutes: g.playtime,
    lastPlayedAt: playing?.appId === g.appId ? now : null,
    finale: () => steamFinale(steamId, g.appId, g.name, { timeout: FINALE_ASK_MS }),
  }));
  return { rows, fp, deepTitles: list.length, tokenPatch: {}, played, steam2w };
}

// ---------------------------------------------------------------- PSN

export async function bootstrapPsnTokens(
  accessToken: string,
  refreshToken: string | null,
  expiresAt: number | null
): Promise<{ tokens: PsnStoredTokens; bootstrapped: boolean } | null> {
  if (accessToken) {
    return { tokens: { accessToken, refreshToken, expiresAt }, bootstrapped: false };
  }
  if (!refreshToken) return null;
  const raw = await exchangeRefreshTokenForAuthTokens(refreshToken);
  const now = Date.now();
  return {
    tokens: {
      accessToken: raw.accessToken,
      refreshToken: raw.refreshToken || refreshToken,
      expiresAt: now + Math.max(30, Number(raw.expiresIn || 3600) - 60) * 1000,
    },
    bootstrapped: true,
  };
}

export function psnTokenPatch(t: Partial<PsnStoredTokens>, into: Record<string, unknown>) {
  if (!t.accessToken) return;
  into.psnAccessToken = t.accessToken;
  if (t.refreshToken) into.psnRefreshToken = t.refreshToken;
  if (t.expiresAt) into.psnTokenExpiresAt = t.expiresAt;
}

async function scanPsn(
  d: Record<string, any>,
  prev: Fingerprint | undefined,
  forceAll: boolean,
  now: number,
  withPlayed: boolean,
  showLive: boolean
): Promise<PlatformScan> {
  const tokenPatch: Record<string, unknown> = {};
  const boot = await bootstrapPsnTokens(
    String(d.psnAccessToken || "").trim(),
    String(d.psnRefreshToken || "").trim() || null,
    d.psnTokenExpiresAt != null ? Number(d.psnTokenExpiresAt) : null
  );
  if (!boot) return { rows: [], fp: {}, deepTitles: 0, tokenPatch };
  let tokens = boot.tokens;
  if (boot.bootstrapped) psnTokenPatch(tokens, tokenPatch);

  const titlesRes = await fetchPsnTitles(tokens, { limit: PSN_PROBE_LIMIT });
  if (titlesRes.refreshed) {
    tokens = { ...tokens, ...titlesRes.refreshed };
    psnTokenPatch(titlesRes.refreshed, tokenPatch);
  }

  // Son kupa alınan oyun (Keşfet kartı arka planı) — değiştiyse profile yazılır, ek istek yok
  {
    let best: { name: string; iconUrl: string | null; atMs: number } | null = null;
    for (const t of titlesRes.data?.titles || []) {
      const at = Date.parse(String(t.lastUpdatedDateTime || ""));
      if (!Number.isFinite(at) || !t.name) continue;
      if (!best || at > best.atMs) best = { name: String(t.name).trim(), iconUrl: t.iconUrl || null, atMs: at };
    }
    const cur = d.psnLastTitle as { name?: string; atMs?: number } | undefined;
    if (best && (cur?.name !== best.name || Number(cur?.atMs || 0) !== best.atMs)) {
      tokenPatch.psnLastTitle = best;
    }
  }

  // Pencere içinde güncellenen başlıklar — kupa kazanılınca lastUpdatedDateTime değişir
  const titles = (titlesRes.data?.titles || []).filter(
    (t) =>
      t.npCommunicationId &&
      withinFeedWindow(Date.parse(String(t.lastUpdatedDateTime || "")), now)
  );
  const fp: Fingerprint = {};
  for (const t of titles) {
    fp[String(t.npCommunicationId)] = String(t.lastUpdatedDateTime || "");
  }

  const ids = changedIds(fp, prev, forceAll).slice(0, DEEP_TITLES_MAX);
  const rows: AchRow[] = [];
  for (const id of ids) {
    const t = titles.find((x) => String(x.npCommunicationId) === id)!;
    try {
      const tro = await fetchPsnTitleTrophies(tokens, id, t.npServiceName || null);
      if (tro.refreshed) {
        tokens = { ...tokens, ...tro.refreshed };
        psnTokenPatch(tro.refreshed, tokenPatch);
      }
      const trophies = tro.data?.trophies || [];
      const total = trophies.length;
      const unlocked = trophies.filter((x) => x.earned).length;
      const completionPct = total ? Math.round((unlocked / total) * 100) : 0;
      for (const tr of trophies) {
        if (!tr.earned || !tr.earnedDateTime) continue;
        const ms = Date.parse(tr.earnedDateTime);
        if (!withinFeedWindow(ms, now)) continue;
        const typ = String(tr.trophyType || "").toLowerCase().trim();
        const rateRaw = Number(String(tr.trophyEarnedRate || "").replace("%", ""));
        rows.push({
          platform: "psn",
          name: String(tr.trophyName || "Trophy").trim(),
          description: String(tr.trophyDetail || "").trim() || null,
          icon: tr.trophyIconUrl || t.iconUrl || null,
          gameName: String(t.name || "PlayStation").trim(),
          gameId: id,
          unlockedAt: new Date(ms).toISOString(),
          updatedAt: new Date(now).toISOString(),
          trophyType: ["bronze", "silver", "gold", "platinum"].includes(typ)
            ? (typ as PsnTrophyType)
            : null,
          unlocked: total ? unlocked : null,
          total: total || null,
          completionPct: total ? completionPct : null,
          gameIcon: t.iconUrl || null,
          rarityPercent: Number.isFinite(rateRaw) ? rateRaw : null,
          ms,
        });
      }
    } catch {
      // Bu başlık başarısız: parmak izini yazma ki sonraki turda tekrar denensin
      delete fp[id];
    }
  }
  // Oyun takibi: oynama süreleri (aynı token akışıyla; yenilenen token kaybolmasın)
  let played: PlayedTitle[] | undefined;
  if (withPlayed) {
    try {
      const pl = await fetchPsnPlayed(tokens, { limit: 20 });
      if (pl.refreshed) {
        tokens = { ...tokens, ...pl.refreshed };
        psnTokenPatch(pl.refreshed, tokenPatch);
      }
      played = (pl.data?.titles || [])
        .filter((t) => t.name)
        .map((t) => ({
          platform: "psn" as const,
          name: t.name,
          minutes: isoMinutes(t.playDuration),
          lastPlayedAt: isoMs(t.lastPlayedDateTime),
          finale: async () => {
            // Son kupa alınan oyunlar arasında yoksa yeni kupa da yoktur
            const hit = (titlesRes.data?.titles || []).find((x) => x.npCommunicationId && normName(String(x.name || "")) === normName(t.name));
            if (!hit) return null;
            const id = String(hit.npCommunicationId);
            const tro = await fetchPsnTitleTrophies(tokens, id, hit.npServiceName || null);
            if (tro.refreshed) {
              tokens = { ...tokens, ...tro.refreshed };
              psnTokenPatch(tro.refreshed, tokenPatch);
            }
            return listFinale(`psn:${id}`, t.name, psnEarned(tro.data?.trophies || []), { timeout: FINALE_ASK_MS });
          },
        }));
    } catch {
      /* süre alınamazsa takip bu turda PSN'siz çalışır */
    }
  }

  // Canlı durum: gizleyen oyuncuya hiç sorulmaz
  let live: LiveCheck = showLive ? undefined : null;
  if (showLive) {
    try {
      const pr = await fetchPsnPresence(tokens, d.psnAccountId);
      if (pr.refreshed) psnTokenPatch(pr.refreshed, tokenPatch);
      const game = pr.data?.game;
      live = game?.name ? { platform: "psn", game: game.name, iconUrl: game.iconUrl } : null;
    } catch {
      /* sorulamadı: eski kayıt süresi dolana kadar kalır */
    }
  }
  return { rows, fp, deepTitles: ids.length, tokenPatch, played, live };
}

// ---------------------------------------------------------------- Xbox

async function scanXbox(
  d: Record<string, any>,
  prev: Fingerprint | undefined,
  forceAll: boolean,
  now: number,
  showLive: boolean
): Promise<PlatformScan> {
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

  const history = await fetchXboxTitleHistory(bundle.session, XBOX_PROBE_LIMIT);
  const titles = history.filter(
    (t) => t.titleId && withinFeedWindow(Date.parse(String(t.lastPlayed || "")), now)
  );
  // Başarım sayısı değişince (yeni kilit açıldı) veya yeniden oynanınca tetiklenir
  const fp: Fingerprint = {};
  for (const t of titles) {
    fp[String(t.titleId)] = `${t.achievement?.currentAchievements ?? ""}|${t.lastPlayed}`;
  }

  const ids = changedIds(fp, prev, forceAll).slice(0, DEEP_TITLES_MAX);
  const rows: AchRow[] = [];
  for (const id of ids) {
    const t = titles.find((x) => String(x.titleId) === id)!;
    try {
      const list = await fetchXboxAchievements(bundle.session, id);
      const total = list.length;
      const unlocked = list.filter((a) => a.unlocked).length;
      const completionPct = total ? Math.round((unlocked / total) * 100) : 0;
      for (const a of list) {
        if (!a.unlocked || !a.unlockedAt) continue;
        const ms = Date.parse(a.unlockedAt);
        if (!withinFeedWindow(ms, now)) continue;
        const gs = Number(a.gamerscore || 0);
        rows.push({
          platform: "xbox",
          name: String(a.name || "Achievement").trim(),
          description: String(a.description || "").trim() || null,
          icon: a.iconUrl || t.displayImage || null,
          gameName: String(t.name || "Xbox").trim(),
          gameId: id,
          unlockedAt: new Date(ms).toISOString(),
          updatedAt: new Date(now).toISOString(),
          unlocked: total ? unlocked : null,
          total: total || null,
          completionPct: total ? completionPct : null,
          gameIcon: t.displayImage || null,
          gamerscore: gs > 0 ? gs : null,
          rarityPercent:
            a.rarityPercent != null && Number.isFinite(a.rarityPercent)
              ? a.rarityPercent
              : null,
          ms,
        });
      }
    } catch {
      delete fp[id];
    }
  }
  const played: PlayedTitle[] = history
    .filter((t) => t.name)
    .map((t) => ({
      platform: "xbox" as const,
      name: t.name,
      minutes: t.minutesPlayed,
      lastPlayedAt: isoMs(t.lastPlayed),
      ach: t.achievement?.totalAchievements
        ? { got: Math.min(t.achievement.currentAchievements || 0, t.achievement.totalAchievements), total: t.achievement.totalAchievements }
        : null,
      finale: async () => listFinale(`xbox:${t.titleId}`, t.name, xboxEarned(await fetchXboxAchievements(bundle.session, String(t.titleId))), { timeout: FINALE_ASK_MS }),
    }));
  const live: LiveCheck = showLive
    ? await fetchXboxPresence(bundle.session).then(
        ({ game }) => (game?.name ? { platform: "xbox" as const, game: game.name, iconUrl: game.iconUrl } : null),
        () => undefined
      )
    : null;
  return { rows, fp, deepTitles: ids.length, tokenPatch, played, live };
}

// ---------------------------------------------------------------- kilit

async function acquireLock(now: number) {
  const meta = await docGetMeta(CRON_STATE_PATH);
  if (meta && Number(meta.data.lockUntil || 0) > now) return false;
  try {
    await docCommit(
      [
        {
          type: "set",
          path: CRON_STATE_PATH,
          data: { lockUntil: now + LOCK_MS },
          mask: ["lockUntil"],
          ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }),
        },
      ]
    );
    return true;
  } catch {
    // Ön koşul tuttu değil → başka çalışma kilidi aldı
    return false;
  }
}

// ---------------------------------------------------------------- ana akış

type EligibleUser = {
  uid: string;
  data: Record<string, any>;
  state: ScanState;
  steamId: string | null;
  hasPsn: boolean;
  hasXbox: boolean;
  /** Epic / Nintendo bağlantısı (masaüstü senkronu ya da içe aktarma) */
  hasImport: boolean;
};

/** Epic / Nintendo bağlantısı olan oyuncular (platform_connections/{uid}_{platform}); saatlik önbellek */
async function importUids(): Promise<Set<string>> {
  const key = "track:import-uids:v1";
  const hit = await cacheGet<string[]>(key).catch(() => null);
  if (Array.isArray(hit)) return new Set(hit);
  const rows = await docList("platform_connections", ["state"]).catch(() => null);
  if (!rows) return new Set();
  const uids = [...new Set(rows.map((r) => r.id.slice(0, Math.max(0, r.id.lastIndexOf("_")))).filter(Boolean))];
  await cacheSet(key, uids, 60 * 60).catch(() => {});
  return new Set(uids);
}

/** Bu kadar süre kalmadıysa oyun takibine başlanmaz */
const TRACK_MARGIN_MS = 8_000;

export async function runDiscoverAchievementCron(): Promise<DiscoverAchCronResult> {
  const started = Date.now();
  const deadline = started + BUDGET_MS;
  const errors: string[] = [];
  const result: DiscoverAchCronResult = {
    ok: false,
    eligible: 0,
    probed: 0,
    pending: 0,
    deepTitles: 0,
    newAchievements: 0,
    usersUpdated: 0,
    platformErrors: 0,
    errors,
    durationMs: 0,
  };
  const finish = () => {
    result.errors = errors.slice(0, 20);
    result.durationMs = Date.now() - started;
    return result;
  };


  if (!(await acquireLock(started))) {
    result.ok = true;
    result.skipped = "locked";
    return finish();
  }

  const [users, states] = await Promise.all([
    listUsers(
      [
        "uid",
        "steamId",
        "psnAccessToken",
        "psnRefreshToken",
        "psnTokenExpiresAt",
        "psnAccountId",
        "xboxAccessToken",
        "xboxRefreshToken",
        "xboxTokenExpiresAt",
        "recentAchievements",
        "lastAchievement",
        "psnLastTitle",
        // oyun takibi (etkinlik görünürlüğü)
        "activityPublic",
        "completionUseAchievements",
        // canlı bildirim (liveFriendNotify)
        "livePresence",
        "discoverShowLive",
        "notifyFriendLive",
        "firstName",
        "lastName",
        "displayName",
        "username",
        "avatarUrl",
        "photoURL",
        // yeni üye bildirimi (signupMail)
        "email",
      ]
    ),
    docList(SCAN_STATE_COLL, []),
  ]);
  const withImport = await importUids();
  const stateById = new Map(states.map((s) => [s.id, s.data]));

  const eligible: EligibleUser[] = [];
  for (const u of users) {
    const d = u.data || {};
    const steamId = String(d.steamId || "").trim();
    const user: EligibleUser = {
      uid: String(d.uid || u.id).trim() || u.id,
      data: d,
      state: readState(stateById.get(u.id)),
      steamId: /^\d{17}$/.test(steamId) ? steamId : null,
      hasPsn: !!String(d.psnAccessToken || d.psnRefreshToken || "").trim(),
      hasXbox: !!String(d.xboxAccessToken || d.xboxRefreshToken || "").trim(),
      hasImport: withImport.has(u.id),
    };
    if (user.steamId || user.hasPsn || user.hasXbox || user.hasImport) eligible.push(user);
  }
  result.eligible = eligible.length;

  // En uzun süredir yoklanmayan önce; çok yakın zamanda yoklananı atla
  const queue = eligible
    .filter((u) => started - u.state.probeAt >= PROBE_MIN_INTERVAL_MS)
    .sort((a, b) => a.state.probeAt - b.state.probeAt);

  // Tüm Steam bağlı oyuncular: hem başarım yoklaması hem canlı bildirimi kullanır
  const nowPlaying = await steamNowPlaying(
    eligible.map((u) => u.steamId).filter((x): x is string => !!x)
  );

  let invalidateHome = false;

  await runPool(
    queue,
    CONCURRENCY,
    () => Date.now() > deadline - STOP_MARGIN_MS,
    async (u) => {
      const now = Date.now();
      const forceAll = now - u.state.deepAt >= DEEP_EVERY_MS;
      const trackDue =
        now - (u.state.track?.at || 0) >= TRACK_EVERY_MS && Date.now() < deadline - TRACK_MARGIN_MS;
      const next: ScanState = {
        probeAt: now,
        deepAt: forceAll ? now : u.state.deepAt,
        fp: { ...u.state.fp },
        errors: {},
        errorAt: null,
        track: u.state.track ?? null,
        tempo: u.state.tempo ?? null,
      };
      const played: PlayedTitle[] = [];
      let steam2w: number | null = null;
      const found: AchRow[] = [];
      const userPatch: Record<string, unknown> = {};

      const showLive = resolveDiscoverPrivacy(u.data).showLive;
      const jobs: Array<[Plat, () => Promise<PlatformScan>]> = [];
      if (u.steamId) {
        const sid = u.steamId;
        jobs.push(["steam", () => scanSteam(sid, u.state.fp.steam, forceAll, nowPlaying.get(sid), now)]);
      }
      if (u.hasPsn) jobs.push(["psn", () => scanPsn(u.data, u.state.fp.psn, forceAll, now, trackDue, showLive)]);
      if (u.hasXbox) jobs.push(["xbox", () => scanXbox(u.data, u.state.fp.xbox, forceAll, now, showLive)]);

      // Platformlar paralel: biri yavaşsa diğerlerini bekletmesin
      const settled = await Promise.allSettled(jobs.map(([, fn]) => fn()));
      settled.forEach((s, i) => {
        const plat = jobs[i]![0];
        if (s.status === "fulfilled") {
          found.push(...s.value.rows);
          next.fp[plat] = s.value.fp;
          Object.assign(userPatch, s.value.tokenPatch);
          result.deepTitles += s.value.deepTitles;
          if (s.value.played) played.push(...s.value.played);
          if (s.value.steam2w != null) steam2w = s.value.steam2w;
        } else {
          next.errors[plat] = errText(s.reason);
          next.errorAt = now;
          result.platformErrors += 1;
          errors.push(`${plat}:${u.uid}:${next.errors[plat]}`);
        }
      });

      const checks = settled.flatMap((s, i): LiveCheck[] => (jobs[i]![0] === "steam" ? [] : [s.status === "fulfilled" ? s.value.live : undefined]));
      const presence = nextPresence(u.data.livePresence, checks, now);
      if (presence !== undefined) {
        userPatch.livePresence = presence;
        // Canlı listesi bu turun sonunda aynı kayıttan kurulur
        u.data.livePresence = presence;
      }

      // Otomatik oyun takibi: Şu an oynadıklarım'a ekleme ve süreyle bitirme
      if (trackDue) {
        try {
          if (u.hasImport) played.push(...(await importTitles(u.uid, now)));
          const tr = await trackUserPlay({
            uid: u.uid,
            user: u.data,
            titles: played,
            prev: u.state.track ?? null,
            steamNowAppId: u.steamId ? nowPlaying.get(u.steamId)?.appId ?? null : null,
            now,
          });
          next.track = tr.state;
          // Oyun temposu: bu turda oynanan süreler güne / saate / oturuma
          const tempo = recordTempo(u.state.tempo ?? null, tempoChunks(played, u.state.track ?? null, now), now, steam2w);
          if (tempo.changed) next.tempo = tempo.state;
          result.tracked = (result.tracked || 0) + 1;
          result.autoAdded = (result.autoAdded || 0) + tr.added.length;
          result.autoCompleted = (result.autoCompleted || 0) + tr.completed.length;
          for (const e of tr.errors) errors.push(`track:${u.uid}:${e}`);
          // Takip sırasında yenilenen oturum kaybolmasın
          for (const s of settled) if (s.status === "fulfilled") Object.assign(userPatch, s.value.tokenPatch);
        } catch (e: any) {
          errors.push(`track:${u.uid}:${errText(e)}`);
        }
      }

      const merged = mergeAchievements(existingAchievements(u.data), found, now);
      if (merged.changed) {
        userPatch.recentAchievements = merged.list;
        userPatch.lastAchievement = merged.list[0] ?? null;
      }

      const userChanged = Object.keys(userPatch).length > 0;
      const extra: WriteOp[] = [{ type: "set", path: `${SCAN_STATE_COLL}/${u.uid}`, data: next }];
      // Yeni başarım → sıralama puanı 2 saat beklemeden bir sonraki turda hesaplansın
      if (merged.added > 0) extra.push(rankDirtyOp(u.uid, "achievement", now));

      try {
        await commitUser(u.uid, userPatch, { extra });
        result.probed += 1;
        if (userChanged) result.usersUpdated += 1;
        if (merged.changed) invalidateHome = true;
        result.newAchievements += merged.added;
      } catch (e: any) {
        errors.push(`write:${u.uid}:${errText(e)}`);
      }
    }
  );

  result.pending = Math.max(0, queue.length - result.probed);
  result.ok = true;

  try {
    result.live = await runLiveFriendNotify(users, nowPlaying);
  } catch (e: any) {
    errors.push(`live:${errText(e)}`);
  }

  try {
    await notifyNewMembers(users);
  } catch (e: any) {
    errors.push(`signup_mail:${errText(e)}`);
  }

  if (invalidateHome) {
    // Sonraki Keşfet isteği taze recentAchievements ile kurulsun
    await cacheDel(cacheKeys.discoverHome()).catch((e: any) =>
      errors.push(`cache:${errText(e)}`)
    );
  }

  finish();
  try {
    await docCommit(
      [
        {
          type: "set",
          path: CRON_STATE_PATH,
          data: {
            lockUntil: 0,
            lastRunAt: new Date().toISOString(),
            lastStats: {
              eligible: result.eligible,
              probed: result.probed,
              pending: result.pending,
              deepTitles: result.deepTitles,
              newAchievements: result.newAchievements,
              usersUpdated: result.usersUpdated,
              platformErrors: result.platformErrors,
              tracked: result.tracked || 0,
              autoAdded: result.autoAdded || 0,
              autoCompleted: result.autoCompleted || 0,
              durationMs: result.durationMs,
            },
            lastErrors: result.errors.slice(0, 10),
          },
          mask: ["lockUntil", "lastRunAt", "lastStats", "lastErrors"],
        },
      ]
    );
  } catch (e: any) {
    errors.push(`state:${errText(e)}`);
  }
  return result;
}

/** FEED penceresi dışa açık (testler / admin ekranı için) */
export const DISCOVER_CRON_WINDOW_MS = FEED_ACH_MAX_AGE_MS;
