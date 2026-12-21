/**
 * "Ne oynasam" için oyuncunun tüm kütüphanesi (Steam, PlayStation, Xbox, Epic, Nintendo + Bitirdiklerim)
 * ve IGDB özellikleri. Hepsi sunucuda okunur; istemciden oynama verisi kabul edilmez.
 */
import { readGameList } from "../library/gameLists";
import { isNintendoDemoTitle } from "~/utils/platforms/isNintendoDemoTitle";
import { FIT_KEYWORDS, type FitController, type FitGame, type FitPlay } from "~/utils/play-fit/playFit";
import { cacheGet, cacheSet } from "../../infra/cache";
import { bootstrapPsnTokens, errText, psnTokenPatch } from "../discover/discoverAchievementCron";
import { docGet, docList } from "../../infra/docStore";
import { commitUser, getUser } from "../users/privateFields";
import { igdbImageUrl } from "../../integrations/igdb/igdb";
import { fetchPsnPlayed, fetchPsnTitles, type PsnStoredTokens } from "../../integrations/psn/psnApi";
import { steamGet } from "../../integrations/steam/steamApi";
import { gameFacts, igdbQueued, nameToIgdb, normName, steamToIgdb } from "../library/timeToBeat";
import { fetchXboxTitleHistory, xboxSessionFromMsa } from "../../integrations/xbox/xboxApi";

const PROFILE_TTL_SEC = 30 * 60;
const TRAITS_TTL_SEC = 14 * 24 * 3600;
/** Profili çıkarmaya yeten en çok oynanan oyun sayısı */
const MAX_GAMES = 200;
/** Konsol/Epic adları tek tek aranır; yalnızca ilk seferde sürer (sonuç kalıcı saklanır) */
const NAME_BUDGET_MS = 20_000;
/** Bundan az oynanan oyun fikir vermez */
const MIN_MINUTES = 20;

export type LibraryRow = {
  platform: "steam" | "psn" | "xbox" | "epic" | "nintendo";
  name: string;
  appId?: number;
  minutes: number;
  got: number;
  total: number | null;
  allAch?: boolean;
  /** Platformun verdiği tamamlanma yüzdesi (Xbox: başarı puanına göre) */
  pct?: number | null;
  /** Son dönemde günde ortalama dakika */
  perDay?: number;
  /** Platformun verdiği kapak (Steam'de numaradan üretilir) */
  image?: string | null;
  /** Son oynama (ms) */
  lastPlayedAt?: number | null;
  /** Son başarım / kupa (ms; PlayStation'da kupa listesinin son güncellenmesi) */
  lastAchAt?: number | null;
};
type Raw = LibraryRow;

const num = (v: unknown) => (Number(v) > 0 ? Number(v) : 0);
/** ISO tarih → ms (geçersiz / gelecek: null) */
const ms = (v: unknown) => {
  const t = Date.parse(String(v || ""));
  return Number.isFinite(t) && t > 0 && t <= Date.now() + 86_400_000 ? t : null;
};
const later = (a: number | null | undefined, b: number | null | undefined) => (a && b ? Math.max(a, b) : a || b || null);
const trophySum = (t: any) => num(t?.bronze) + num(t?.silver) + num(t?.gold) + num(t?.platinum);

function isoMinutes(raw: unknown) {
  const m = String(raw || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?$/i);
  return m ? num(m[1]) * 1440 + num(m[2]) * 60 + num(m[3]) : 0;
}

/** Yenilenen oturum anahtarı hemen kaydedilir: yenileme eskisini geçersiz kılabiliyor */
export async function saveTokens(uid: string, patch: Record<string, unknown>) {
  await commitUser(uid, patch);
}

export async function steamRows(uid: string, steamId: string): Promise<Raw[]> {
  const [owned, recent, scan, track] = await Promise.all([
    steamGet<{ response?: { games?: { appid: number; name?: string; playtime_forever?: number; rtime_last_played?: number }[] } }>(
      "/IPlayerService/GetOwnedGames/v0001/",
      { steamid: steamId, include_appinfo: 1, include_played_free_games: 1 }
    ),
    // Son 14 günün süresi (Aile Paylaşımı dahil)
    steamGet<{ response?: { games?: { appid: number; playtime_2weeks?: number }[] } }>(
      "/IPlayerService/GetRecentlyPlayedGames/v0001/",
      { steamid: steamId }
    ).catch(() => null),
    // Oyun başına [dakika, açılan başarım, tamamı mı]: puan cron'u zaten tarıyor
    docGet(`rank_scan_state/${uid}`).catch(() => null),
    docGet(`discover_scan_state/${uid}`).catch(() => null),
  ]);
  const ach = (scan?.steam || {}) as Record<string, [number, number, number]>;
  const games = owned.response?.games || [];
  const twoWeeks = new Map((recent?.response?.games || []).map((g) => [g.appid, num(g.playtime_2weeks)]));
  // Aile Paylaşımı ile oynananlar kütüphane listesinde yok: takip cron'unun ölçümünden gelir
  const known = new Set(games.map((g) => g.appid));
  for (const [k, min] of Object.entries((track?.track?.snap || {}) as Record<string, number>)) {
    const id = Number(k.match(/^steam:(\d+)$/)?.[1] || 0);
    if (id && !known.has(id)) games.push({ appid: id, name: `steam_${id}`, playtime_forever: num(min) });
  }
  return games.map((g) => {
    const a = ach[String(g.appid)];
    const all = !!a?.[2];
    return {
      platform: "steam",
      appId: g.appid,
      name: String(g.name || ""),
      minutes: num(g.playtime_forever),
      perDay: (twoWeeks.get(g.appid) || 0) / 14,
      got: num(a?.[1]),
      total: all ? num(a![1]) : null,
      allAch: all,
      lastPlayedAt: num(g.rtime_last_played) ? num(g.rtime_last_played) * 1000 : null,
    };
  });
}

export async function psnRows(uid: string, d: Record<string, any>): Promise<Raw[]> {
  const boot = await bootstrapPsnTokens(
    String(d.psnAccessToken || "").trim(),
    String(d.psnRefreshToken || "").trim() || null,
    d.psnTokenExpiresAt != null ? Number(d.psnTokenExpiresAt) : null
  );
  if (!boot) return [];
  let tokens: PsnStoredTokens = boot.tokens;
  const patch: Record<string, unknown> = {};
  if (boot.bootstrapped) psnTokenPatch(tokens, patch);
  const adopt = (r: Partial<PsnStoredTokens> | null | undefined) => {
    if (!r) return;
    tokens = { ...tokens, ...r };
    psnTokenPatch(r, patch);
  };
  try {
    const byName = new Map<string, Raw>();
    const row = (name: string) => {
      const k = normName(name);
      const r: Raw = byName.get(k) || { platform: "psn", name, minutes: 0, got: 0, total: null };
      if (k) byName.set(k, r);
      return r;
    };
    const titles = await fetchPsnTitles(tokens, { limit: 800 });
    adopt(titles.refreshed);
    for (const t of titles.data?.titles || []) {
      const r = row(String(t.name || ""));
      r.image ||= t.iconUrl || null;
      const got = trophySum(t.earnedTrophies);
      // PS4 ve PS5 sürümü ayrı listelenir: ileride olan sayılır
      if (r.total != null && got <= r.got) continue;
      r.got = got;
      r.total = trophySum(t.definedTrophies) || null;
      r.allAch = t.progress >= 100 || num((t.earnedTrophies as any)?.platinum) > 0;
      r.lastAchAt = got > 0 ? ms(t.lastUpdatedDateTime) : null;
    }
    for (let offset = 0; offset < 600; offset += 200) {
      const res = await fetchPsnPlayed(tokens, { limit: 200, offset });
      adopt(res.refreshed);
      const page = res.data?.titles || [];
      for (const t of page) {
        const r = row(t.name);
        r.image ||= t.imageUrl || null;
        const min = isoMinutes(t.playDuration);
        r.minutes += min;
        r.perDay = num(r.perDay) + perDay(min, t.firstPlayedDateTime, t.lastPlayedDateTime);
        r.lastPlayedAt = later(r.lastPlayedAt, ms(t.lastPlayedDateTime));
      }
      if (page.length < 200) break;
    }
    return [...byName.values()];
  } finally {
    await saveTokens(uid, patch);
  }
}

export async function xboxRows(uid: string, d: Record<string, any>): Promise<Raw[]> {
  const b = await xboxSessionFromMsa({
    accessToken: String(d.xboxAccessToken || "").trim(),
    refreshToken: String(d.xboxRefreshToken || "").trim() || null,
    expiresAt: d.xboxTokenExpiresAt != null ? Number(d.xboxTokenExpiresAt) : null,
  });
  if (b.refreshed) {
    await saveTokens(uid, {
      xboxAccessToken: b.refreshed.accessToken,
      ...(b.refreshed.refreshToken != null ? { xboxRefreshToken: b.refreshed.refreshToken } : {}),
      xboxTokenExpiresAt: b.refreshed.expiresAt,
    });
  }
  return (await fetchXboxTitleHistory(b.session, 200)).map((t) => {
    const got = num(t.achievement?.currentAchievements);
    return {
      platform: "xbox",
      name: t.name,
      minutes: num(t.minutesPlayed),
      image: t.displayImage || null,
      got,
      // Microsoft toplamı sık sık 0 veriyor: bilinmiyor say
      total: num(t.achievement?.totalAchievements) || null,
      allAch: got > 0 && num(t.achievement?.progressPercentage) >= 100,
      // Microsoft açılan sayıyı sık sık 0 veriyor; yüzde ise doğru gelir
      pct: Math.min(100, Math.round(num(t.achievement?.progressPercentage))) || null,
      lastPlayedAt: ms(t.lastPlayed),
    };
  });
}

export async function connectorRows(uid: string, platform: "epic" | "nintendo"): Promise<Raw[]> {
  const docs = await docList(`user_platform_games/${uid}/${platform}`, ["title", "playtimeSeconds", "achievements", "firstPlayedAt", "lastPlayedAt", "lastPlayedDate", "imageUrl"]);
  return docs
    .map(({ data: d }) => {
      const total = num(d.achievements?.total) || null;
      const got = num(d.achievements?.unlocked);
      return {
        platform,
        name: String(d.title || "").trim(),
        image: String(d.imageUrl || "") || null,
        minutes: num(d.playtimeSeconds) / 60,
        perDay: perDay(num(d.playtimeSeconds) / 60, d.firstPlayedAt, d.lastPlayedAt),
        lastPlayedAt: ms(d.lastPlayedAt) || ms(d.lastPlayedDate),
        // Epic başarımları açılış anıyla gelir
        lastAchAt: (Array.isArray(d.achievements?.items) ? d.achievements.items : []).reduce(
          (m: number | null, a: any) => (a?.unlocked ? later(m, ms(a.unlockedAt)) : m),
          null
        ),
        got,
        total,
        allAch: !!total && got >= total,
      };
    })
    .filter((r) => r.name && !(platform === "nintendo" && isNintendoDemoTitle(r.name)));
}

/* ------------------------------------------------------------------ IGDB özellikleri */

const TRAIT_FIELDS = [
  "name,first_release_date,total_rating,total_rating_count",
  "genres,themes,game_modes,player_perspectives,keywords.name",
  "similar_games,collections,franchises,platforms,cover.image_id",
  "involved_companies.company,involved_companies.developer",
  "external_games.uid,external_games.external_game_source",
].join(",");
const ids = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((n) => n > 0) : []);

/** Süreler hariç: onlar gameFacts'te ayrı saklanıyor */
type Traits = Omit<FitGame, "ttb" | "kind" | "upcoming" | "year"> & { releasedAt: number };

function toTraits(g: Record<string, any>): Traits {
  const keys = new Set<string>();
  for (const k of g.keywords || []) {
    const hit = FIT_KEYWORDS[String(k?.name || "").toLowerCase()];
    if (hit) keys.add(hit);
  }
  return {
    id: g.id,
    name: String(g.name || ""),
    cover: igdbImageUrl(g.cover?.image_id, "cover_big"),
    releasedAt: num(g.first_release_date) * 1000,
    rating: num(g.total_rating_count) >= 5 ? num(g.total_rating) : null,
    genres: ids(g.genres),
    themes: ids(g.themes),
    modes: ids(g.game_modes),
    persp: ids(g.player_perspectives),
    keys: [...keys],
    similar: ids(g.similar_games),
    // Koleksiyon ve franchise kimlikleri çakışmasın
    series: [...ids(g.collections), ...ids(g.franchises).map((x) => -x)],
    devs: (g.involved_companies || []).filter((c: any) => c?.developer).map((c: any) => Number(c.company)),
    platforms: ids(g.platforms),
    steamAppId: num((g.external_games || []).find((x: any) => x?.external_game_source === 1)?.uid) || null,
  };
}

const traitKey = (id: number) => `playfit:traits:v2:${id}`;

export async function fitGames(want: number[]): Promise<Map<number, FitGame>> {
  const found = new Map<number, Traits>();
  const missing: number[] = [];
  await Promise.all(
    [...new Set(want)].map(async (id) => {
      const hit = await cacheGet<Traits>(traitKey(id)).catch(() => null);
      if (hit) found.set(id, hit);
      else missing.push(id);
    })
  );
  for (let i = 0; i < missing.length; i += 100) {
    const part = missing.slice(i, i + 100);
    const rows = await igdbQueued<Record<string, any>[]>(
      "games",
      `fields ${TRAIT_FIELDS}; where id = (${part.join(",")}); limit 100;`
    );
    const fresh = (rows || []).map(toTraits);
    for (const t of fresh) found.set(t.id, t);
    await Promise.all(fresh.map((t) => cacheSet(traitKey(t.id), t, TRAITS_TTL_SEC).catch(() => {})));
  }
  const facts = await gameFacts([...found.keys()]);
  const now = Date.now();
  return new Map(
    [...found].map(([id, { releasedAt, ...t }]) => [
      id,
      {
        ...t,
        year: releasedAt ? new Date(releasedAt).getUTCFullYear() : null,
        upcoming: !releasedAt || releasedAt > now,
        ttb: facts.get(id)?.ttb ?? null,
        kind: facts.get(id)?.kind ?? "unknown",
      },
    ])
  );
}

/** Steam mağazasındaki kol desteği (Steam'de yoksa ya da okunamazsa null) */
export async function controllerSupport(appId: number | null): Promise<FitController> {
  if (!appId) return null;
  try {
    const r = await $fetch<Record<string, any>>("https://store.steampowered.com/api/appdetails", {
      query: { appids: appId, filters: "basic" },
      timeout: 4_000,
    });
    const d = r?.[String(appId)]?.data;
    if (!d) return null;
    return d.controller_support === "full" ? "full" : d.controller_support ? "partial" : "none";
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ kütüphane */

export type FitLibrary = { plays: FitPlay[]; missing: string[]; /** Günde ortalama oynadığı saat; ölçülemiyorsa null */ daily: number | null };
/** Günlük ortalama bu kadar günden hesaplanır (Steam yalnızca son 14 günü verir) */
const DAILY_DAYS = 60;
const DAY_MS = 86_400_000;
const msOf = (v: unknown) => (typeof v === "number" ? v : Date.parse(String(v || ""))) || 0;
/** Oyunun ilk–son oynanma arasına eşit yayıldığı varsayımıyla, son DAILY_DAYS güne düşen dakika / gün */
export function perDay(minutes: number, first: unknown, last: unknown, now = Date.now()) {
  const l = Math.min(now, msOf(last));
  const f = msOf(first);
  const from = now - DAILY_DAYS * DAY_MS;
  if (!f || l < from || f > l) return 0;
  const share = f >= from ? 1 : (l - from) / (l - f);
  return (minutes * share) / DAILY_DAYS;
}
/** Günde 10 dakikadan az ya da ölçüm yoksa tempo gösterilmez */
function dailyHours(rows: Raw[]) {
  const min = rows.reduce((s, r) => s + num(r.perDay), 0);
  return min < 10 ? null : Math.min(14, Math.round(min / 6) / 10);
}
const steamIdOf = (id: unknown) => Number(String(id ?? "").match(/^steam_(\d+)$/)?.[1] || 0);

export async function fitLibrary(uid: string): Promise<FitLibrary> {
  const cacheKey = `playfit:lib:v4:${uid}`;
  const hit = await cacheGet<FitLibrary>(cacheKey).catch(() => null);
  if (hit) return hit;

  const d = (await getUser(uid)) || {};
  const steamId = String(d.steamId || "").trim();
  const missing: string[] = [];
  const read = async (name: string, on: boolean, fn: () => Promise<Raw[]>): Promise<Raw[]> => {
    if (!on) return [];
    try {
      return await fn();
    } catch (e) {
      console.warn("[play-fit]", name, errText(e));
      missing.push(name);
      return [];
    }
  };
  const [lists, ...rows] = await Promise.all([
    readGameList(uid, "completed_games").catch(() => []),
    read("steam", /^\d{17}$/.test(steamId), () => steamRows(uid, steamId)),
    read("psn", !!(d.psnAccessToken || d.psnRefreshToken), () => psnRows(uid, d)),
    read("xbox", !!(d.xboxAccessToken || d.xboxRefreshToken), () => xboxRows(uid, d)),
    read("epic", true, () => connectorRows(uid, "epic")),
    read("nintendo", true, () => connectorRows(uid, "nintendo")),
  ]);

  const raws = rows
    .flat()
    .filter((r) => r.name && (r.minutes >= MIN_MINUTES || (r.minutes === 0 && r.got >= 3)))
    .sort((a, b) => b.minutes + b.got * 20 - (a.minutes + a.got * 20))
    .slice(0, MAX_GAMES);

  const steamMap = await steamToIgdb([...raws.map((r) => r.appId || 0), ...lists.map((x) => steamIdOf(x.data.id))]);
  const names = [...new Set(raws.filter((r) => !r.appId).map((r) => r.name))];
  const nameMap = new Map<string, number>();
  const deadline = Date.now() + NAME_BUDGET_MS;
  // nameToIgdb çağrı başına en fazla 10 yeni ad arar
  for (let i = 0; i < names.length && Date.now() < deadline; i += 10) {
    for (const [k, v] of await nameToIgdb(names.slice(i, i + 10))) nameMap.set(k, v);
  }

  const declared = new Set<number>();
  const declaredNames = new Set<string>();
  for (const { data } of lists) {
    const app = steamIdOf(data.id);
    const igdb = app ? steamMap.get(app) : /^\d+$/.test(String(data.id ?? "")) ? Number(data.id) : 0;
    if (igdb) declared.add(igdb);
    const name = normName(String(data.name || ""));
    if (name) declaredNames.add(name);
  }

  // Aynı oyun birden çok platformda: süreler toplanır, başarımda en iyisi alınır
  const merged = new Map<number, Omit<FitPlay, "game">>();
  for (const r of raws) {
    const id = r.appId ? steamMap.get(r.appId) : nameMap.get(normName(r.name));
    if (!id) continue;
    const m = merged.get(id) || {
      minutes: 0,
      got: 0,
      total: null,
      allAch: false,
      declared: declared.has(id),
      consoleMinutes: 0,
      refs: {},
    };
    if (r.platform === "steam") m.refs!.steam ??= r.appId;
    else if (r.platform === "psn" || r.platform === "xbox") m.refs![r.platform] ??= r.name;
    m.minutes += r.minutes;
    if (r.platform === "psn" || r.platform === "nintendo" || r.platform === "xbox") m.consoleMinutes += r.minutes;
    if (r.got > m.got || m.total == null) {
      m.got = Math.max(m.got, r.got);
      m.total = r.total;
    }
    m.allAch ||= !!r.allAch;
    m.declared ||= declaredNames.has(normName(r.name));
    merged.set(id, m);
  }
  const games = await fitGames([...merged.keys()]);
  const plays: FitPlay[] = [];
  for (const [id, m] of merged) {
    const game = games.get(id);
    if (game) plays.push({ ...m, minutes: Math.round(m.minutes), consoleMinutes: Math.round(m.consoleMinutes), game });
  }
  const lib = { plays, missing, daily: dailyHours(rows.flat()) };
  if (!missing.length) await cacheSet(cacheKey, lib, PROFILE_TTL_SEC).catch(() => {});
  return lib;
}
