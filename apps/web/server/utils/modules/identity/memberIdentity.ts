/**
 * Oyuncu Kimliği (sunucu): üyenin bağlı tüm platformlarından tek kart. Yalnızca kendi kartı (giriş ister).
 *
 * - Kütüphane: "Ne oynasam" okuyucuları (Steam, PlayStation, Xbox, Epic, Nintendo); token yenileme onlarda
 * - Aynı oyun: Steam numarası / IGDB eşleşmesi / adla birleşir; süreler toplanır, fiyat bir kez sayılır
 * - Fiyat ve Türkçe: Steam TR mağazası (GetItems). Konsol / Epic oyunu IGDB'den Steam karşılığıyla fiyatlanır
 * - Tempo: takip cron'unun ölçtüğü haftalık süre (yoksa platformların son dönem ortalaması)
 * - Sonuç 6 saat önbellekte; yüzdelik için saat histogramına üye başına bir kez eklenir
 */
import { cacheGet, cacheHgetall, cacheHincr, cacheSet, cacheSetNx } from "../../infra/cache";
import { docGet } from "../../infra/docStore";
import { artOf, steamGet, steamHeaderUrl } from "../../integrations/steam/steamApi";
import { usdTryRate } from "../library/libraryValueServer";
import { gameFacts, igdbCardGames, nameToIgdb, normName, steamToIgdb } from "../library/timeToBeat";
import { connectorRows, psnRows, steamRows, xboxRows, type LibraryRow } from "../play-fit/playFitLibrary";
import { igdbToSteam } from "../radar/priceWatch";
import { getUser } from "../users/privateFields";
import { errText } from "../discover/discoverAchievementCron";
import { cleanTtb } from "~/utils/games/completion";
import { readTempo, tempoProfile } from "~/utils/games/playTempo";
import {
  BACKLOG_MAX_MIN,
  HOUR_BUCKETS,
  hourBucket,
  hourPercentile,
  identityStats,
  type IdentityGame,
  type IdentityStats,
} from "~/utils/identity/gamerIdentity";

const RESULT_TTL = 6 * 3600;
const FACT_TTL = 3 * 24 * 3600;
const HIST_KEY = "identity:hours:v1";
const resultKey = (uid: string) => `identity:member:v1:${uid}`;
/** Konsol / Epic adları IGDB'de aranır; ilk seferde sürer, sonuç kalıcı saklanır */
const NAME_BUDGET_MS = 20_000;
const MAX_NAMES = 300;
const TTB_SAMPLE = 60;
/** Türkçe: Steam ELanguage 21 */
const TURKISH = 21;
/** "Yenile" en fazla bu sıklıkla */
export const FRESH_MIN_GAP_MS = 10 * 60 * 1000;

export type IdentityPlatform = "steam" | "psn" | "xbox" | "epic" | "nintendo";
export type IdentityTop = { name: string; hours: number; image: string | null; platforms: IdentityPlatform[] };
export type IdentityPlatformStat = { platform: IdentityPlatform; games: number; hours: number };
export type IdentityResult = {
  name: string;
  avatar: string | null;
  /** En eski hesap (Steam açılışı ya da üyelik), ms */
  createdAt: number | null;
  stats: IdentityStats;
  top: IdentityTop[];
  platforms: IdentityPlatformStat[];
  /** Okunamayan / boş platformlar (ör. Steam oyun ayrıntıları gizli) */
  missing: string[];
  /** Fiyatı bulunamayan oyun sayısı (konsola özel oyunlar vb.) */
  unpriced: number;
  /** Kart sahibinden az oynayan oyuncuların oranı (%); az veride null */
  percentile: number | null;
  at: number;
};

export class IdentityError extends Error {
  constructor(public code: "no_platforms" | "no_games") {
    super(code);
  }
}

type Fact = { p: number | null; c: string | null; f: boolean; tr: boolean; h: string };
const factKey = (appId: number) => `identity:fact:v1:${appId}`;

/** Steam TR: liste fiyatı (kuruş), para birimi, ücretsiz mi, Türkçe mi, kapak */
async function storeFacts(appIds: number[]): Promise<Map<number, Fact>> {
  const out = new Map<number, Fact>();
  const cachedRows = await Promise.all(appIds.map((id) => cacheGet<Fact>(factKey(id)).catch(() => null)));
  const missing: number[] = [];
  appIds.forEach((id, i) => (cachedRows[i] ? out.set(id, cachedRows[i]!) : missing.push(id)));

  const batches: number[][] = [];
  for (let i = 0; i < missing.length; i += 50) batches.push(missing.slice(i, i + 50));
  const run = async (ids: number[]) => {
    const input = {
      ids: ids.map((appid) => ({ appid })),
      context: { language: "turkish", country_code: "TR" },
      data_request: { include_all_purchase_options: true, include_supported_languages: true, include_assets: true },
    };
    try {
      const r = await $fetch<{ response?: { store_items?: Record<string, any>[] } }>(
        "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
        { query: { input_json: JSON.stringify(input) }, timeout: 15_000, retry: 1 }
      );
      for (const it of r?.response?.store_items || []) {
        const appId = Number(it.appid || 0);
        if (!appId) continue;
        const best = it.best_purchase_option || null;
        const cents = Number(best?.original_price_in_cents ?? best?.final_price_in_cents);
        const fmt = String(best?.formatted_final_price || "");
        const fact: Fact = {
          p: Number.isFinite(cents) && cents > 0 ? Math.round(cents) : null,
          c: fmt.includes("₺") || /TL/i.test(fmt) ? "TRY" : fmt.includes("$") ? "USD" : null,
          f: !!it.is_free,
          tr: (it.supported_languages || []).some((l: any) => Number(l?.elanguage) === TURKISH && l?.supported !== false),
          h: artOf(it).header,
        };
        out.set(appId, fact);
        void cacheSet(factKey(appId), fact, FACT_TTL);
      }
    } catch {
      /* bu grup yoksa fiyatsız sayılır */
    }
  };
  for (let i = 0; i < batches.length; i += 4) await Promise.all(batches.slice(i, i + 4).map(run));
  return out;
}

type Merged = {
  key: string;
  name: string;
  minutes: number;
  opened: boolean;
  appId: number;
  igdbId: number;
  image: string | null;
  platforms: Set<IdentityPlatform>;
};

export async function cachedIdentity(uid: string): Promise<IdentityResult | null> {
  return await cacheGet<IdentityResult>(resultKey(uid)).catch(() => null);
}

export async function memberIdentity(uid: string, opts: { fresh?: boolean } = {}): Promise<IdentityResult> {
  if (!opts.fresh) {
    const hit = await cachedIdentity(uid);
    if (hit) return hit;
  }

  const d = (await getUser(uid)) || {};
  const steamId = String(d.steamId || "").trim();
  const hasSteam = /^\d{17}$/.test(steamId);
  const hasPsn = !!(d.psnAccessToken || d.psnRefreshToken);
  const hasXbox = !!(d.xboxAccessToken || d.xboxRefreshToken);
  const missing: string[] = [];
  const read = async (name: IdentityPlatform, on: boolean, fn: () => Promise<LibraryRow[]>) => {
    if (!on) return [] as LibraryRow[];
    try {
      const rows = await fn();
      if (!rows.length && (name === "steam" || name === "psn" || name === "xbox")) missing.push(name);
      return rows;
    } catch (e) {
      console.warn("[identity]", name, errText(e));
      missing.push(name);
      return [] as LibraryRow[];
    }
  };
  const [sum, scan, ...rowSets] = await Promise.all([
    hasSteam
      ? steamGet<{ response?: { players?: Record<string, any>[] } }>("/ISteamUser/GetPlayerSummaries/v0002/", { steamids: steamId }).catch(() => null)
      : Promise.resolve(null),
    docGet(`discover_scan_state/${uid}`).catch(() => null),
    read("steam", hasSteam, () => steamRows(uid, steamId)),
    read("psn", hasPsn, () => psnRows(uid, d)),
    read("xbox", hasXbox, () => xboxRows(uid, d)),
    read("epic", true, () => connectorRows(uid, "epic")),
    read("nintendo", true, () => connectorRows(uid, "nintendo")),
  ]);
  if (!hasSteam && !hasPsn && !hasXbox && !rowSets.some((r) => r.length)) throw new IdentityError("no_platforms");
  // Aile Paylaşımı ile oynanan, kütüphanede olmayan Steam oyunları adsız gelir: kütüphane sayılmaz
  const rows = rowSets.flat().filter((r) => r.name && !/^steam_\d+$/.test(r.name));
  if (!rows.length) throw new IdentityError("no_games");

  // Platform özeti
  const perPlat = new Map<IdentityPlatform, IdentityPlatformStat>();
  for (const r of rows) {
    const p = perPlat.get(r.platform) || { platform: r.platform, games: 0, hours: 0 };
    p.games += 1;
    p.hours += r.minutes / 60;
    perPlat.set(r.platform, p);
  }

  // IGDB eşleşmesi: Steam numarasıyla, diğerleri adla (en çok oynananlardan başlayarak)
  const steamMap = await steamToIgdb(rows.map((r) => r.appId || 0).filter((n) => n > 0)).catch(() => new Map<number, number>());
  const names = [...new Set([...rows].filter((r) => !r.appId).sort((a, b) => b.minutes - a.minutes).map((r) => r.name))].slice(0, MAX_NAMES);
  const nameMap = new Map<string, number>();
  const deadline = Date.now() + NAME_BUDGET_MS;
  for (let i = 0; i < names.length && Date.now() < deadline; i += 10) {
    for (const [k, v] of await nameToIgdb(names.slice(i, i + 10)).catch(() => new Map<string, number>())) nameMap.set(k, v);
  }

  // Birleştir
  const merged = new Map<string, Merged>();
  for (const r of rows) {
    const igdbId = (r.appId ? steamMap.get(r.appId) : nameMap.get(normName(r.name))) || 0;
    const key = igdbId ? `i${igdbId}` : r.appId ? `s${r.appId}` : `n${normName(r.name)}`;
    const m = merged.get(key) || { key, name: r.name, minutes: 0, opened: false, appId: 0, igdbId, image: null, platforms: new Set<IdentityPlatform>() };
    m.minutes += r.minutes;
    // Konsol listesine giren oyun açılmıştır (süre gizli olsa da)
    m.opened ||= r.minutes > 0 || r.got > 0 || r.platform === "psn" || r.platform === "xbox";
    if (r.platform === "steam" && r.appId) {
      m.appId ||= r.appId;
      m.name = r.name;
    }
    m.platforms.add(r.platform);
    merged.set(key, m);
  }
  const list = [...merged.values()];

  // Steam karşılığı (fiyat + Türkçe için)
  const needSteam = [...new Set(list.filter((m) => !m.appId && m.igdbId).map((m) => m.igdbId))];
  const igdb2steam = needSteam.length ? await igdbToSteam(needSteam).catch(() => new Map<number, number>()) : new Map<number, number>();
  for (const m of list) if (!m.appId && m.igdbId) m.appId = igdb2steam.get(m.igdbId) || 0;

  const facts = await storeFacts([...new Set(list.map((m) => m.appId).filter((n) => n > 0))]);
  const usdTry = await usdTryRate();
  const tryCents = (f: Fact | undefined) => {
    if (!f?.p) return null;
    if (f.c === "USD") return usdTry ? Math.round(f.p * usdTry) : null;
    return f.p;
  };
  const games: (IdentityGame & { m: Merged })[] = list.map((m) => {
    const f = m.appId ? facts.get(m.appId) : undefined;
    return {
      appId: m.appId,
      name: m.name,
      minutes: Math.round(m.minutes),
      priceCents: tryCents(f),
      isFree: f?.f ?? false,
      turkish: f?.tr ?? false,
      opened: m.opened,
      m,
    };
  });

  // Birikmiş oyun süreleri: en pahalı 60 tanesi IGDB'den, kalanları ortancayla
  const backlog = games
    .filter((g) => !g.isFree && (g.priceCents ?? 0) > 0 && g.minutes < BACKLOG_MAX_MIN)
    .sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0))
    .slice(0, TTB_SAMPLE);
  if (backlog.length) {
    try {
      const fill = backlog.filter((g) => !g.m.igdbId && g.appId);
      const extra = fill.length ? await steamToIgdb(fill.map((g) => g.appId)) : new Map<number, number>();
      for (const g of fill) g.m.igdbId = extra.get(g.appId) || 0;
      const ttb = await gameFacts([...new Set(backlog.map((g) => g.m.igdbId).filter((n) => n > 0))]);
      for (const g of backlog) {
        const f = ttb.get(g.m.igdbId);
        const t = cleanTtb(f?.ttb || null);
        if (t?.main && f?.kind !== "endless") g.mainHours = t.main;
      }
    } catch {
      /* süre gelmezse ortanca / varsayılan */
    }
  }

  // Tempo: takip cron'unun ölçümü; yoksa platformların son dönem ortalaması
  const now = Date.now();
  const prof = tempoProfile(readTempo((scan as any)?.tempo), now);
  const recent2wMin = prof.source !== "default" ? prof.weeklyMin * 2 : Math.round(rows.reduce((a, r) => a + (Number(r.perDay) || 0), 0) * 14);

  const player = sum?.response?.players?.[0];
  const steamCreated = Number(player?.timecreated) > 0 ? Number(player!.timecreated) * 1000 : null;
  const joined = Number(d.createdAtMs) > 0 ? Number(d.createdAtMs) : Date.parse(String(d.createdAt?.$ts || d.createdAt || "")) || null;
  const createdAt = steamCreated && joined ? Math.min(steamCreated, joined) : steamCreated || joined || null;
  const stats = identityStats(games, { recent2wMin, accountCreatedAt: createdAt, now });

  // İlk 3: Steam kapağı, yoksa IGDB görseli (kart görseline gömülebilen alan adları)
  const topGames = [...games].sort((a, b) => b.minutes - a.minutes).filter((g) => g.minutes > 0).slice(0, 5);
  const needArt = topGames.filter((g) => !g.appId && g.m.igdbId).map((g) => g.m.igdbId);
  const cards = needArt.length ? await igdbCardGames(needArt).catch(() => new Map<number, Record<string, any>>()) : new Map<number, Record<string, any>>();
  const top: IdentityTop[] = topGames.map((g) => ({
    name: g.name,
    hours: Math.round(g.minutes / 60),
    image: g.appId ? facts.get(g.appId)?.h || steamHeaderUrl(g.appId) : String(cards.get(g.m.igdbId)?.background_image || "") || null,
    platforms: [...g.m.platforms],
  }));

  // Yüzdelik: her üye histograma bir kez girer (yıl boyu)
  const hours = stats.totalMin / 60;
  if (await cacheSetNx(`identity:seen:v1:u:${uid}`, 365 * 86_400).catch(() => false)) {
    await cacheHincr(HIST_KEY, [[String(hourBucket(hours)), 1]], 400 * 86_400).catch(() => {});
  }
  const histRaw = await cacheHgetall(HIST_KEY).catch(() => ({}) as Record<string, string>);
  const hist = HOUR_BUCKETS.map((_, i) => Number((histRaw as Record<string, string>)[String(i)]) || 0);

  const order: IdentityPlatform[] = ["steam", "psn", "xbox", "epic", "nintendo"];
  const result: IdentityResult = {
    name: String(d.displayName || d.username || player?.personaname || "Oyuncu").trim().slice(0, 40),
    avatar: String(d.photoURL || player?.avatarfull || "") || null,
    createdAt,
    stats,
    top,
    platforms: order
      .map((p) => perPlat.get(p))
      .filter((p): p is IdentityPlatformStat => !!p)
      .map((p) => ({ ...p, hours: Math.round(p.hours) })),
    missing,
    unpriced: games.filter((g) => g.priceCents == null && !g.isFree).length,
    percentile: hourPercentile(hist, hours),
    at: now,
  };
  await cacheSet(resultKey(uid), result, RESULT_TTL);
  return result;
}
