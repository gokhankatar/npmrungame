import { cached, cacheGet, cacheSet, wantsFresh } from "../../utils/infra/cache";

/**
 * "Dünyada şu an" — en çok oynanan 20 oyun + bu hafta en çok yükselenler.
 *
 *  - Sıra ve geçen haftaki sıra: ISteamChartsService/GetMostPlayedGames (günlük zirveye göre)
 *  - Anlık oyuncu: ISteamChartsService/GetGamesByConcurrentPlayers (tek istek, ilk 100)
 *  - Oyun adı: mağaza API'si, oyun başına 7 gün önbellek
 *  - "Sitede N kişi oynadı": /api/most-played'in Redis'e yazdığı sayım (Firestore'a gitmez)
 *
 * Tamamı 1 saat Redis'te; Steam'e saatte birkaç istekten fazlası gitmez.
 */
type ChartRank = {
  rank?: number;
  appid?: number;
  last_week_rank?: number;
  peak_in_game?: number;
  concurrent_in_game?: number;
};

export type TrendingGame = {
  rank: number;
  /** 0: geçen hafta ilk 100'de değildi */
  lastWeekRank: number;
  appId: number;
  name: string;
  current: number | null;
  peakToday: number | null;
  /** + yükseldi, − düştü, null yeni giriş */
  delta: number | null;
  siteCount?: number;
  /** Sitede oynayanlardan ilk birkaçının adı */
  siteNames?: string[];
  /** Listedeki gösterim sırası (oyun olmayanlar çıkarıldıktan sonra) */
  position?: number;
  /** Yalnızca haftanın yükseleni: mağaza ekran görüntüsü */
  shot?: string;
};

type TrendingPayload = {
  generatedAt: string;
  top: TrendingGame[];
  risers: TrendingGame[];
};

const TTL_SEC = 60 * 60;
const TOP_N = 20;
const RISERS_N = 6;
const NAME_TTL_SEC = 7 * 24 * 3600;
const SITE_PLAYER_COUNTS_KEY = "most-played:site-counts:v2";
/** Oyun olmayan uygulamalar (listeye girmesin) */
const NOT_GAMES =
  /wallpaper engine|soundpad|steam link|steamvr|obs studio|blender|rpg maker|aseprite|krita|\bsdk\b|dedicated server|spacewar|lossless scaling|bongo cat/i;
const NOT_GAME_IDS = new Set([431960, 250820, 993090]);

async function chart(path: string): Promise<ChartRank[]> {
  const res = await $fetch<{ response?: { ranks?: ChartRank[] } }>(
    `https://api.steampowered.com/ISteamChartsService/${path}/v1/`,
    { timeout: 8_000 }
  );
  return res?.response?.ranks || [];
}

async function appName(appId: number): Promise<string> {
  const key = `steam:appname:v1:${appId}`;
  const hit = await cacheGet<string>(key).catch(() => null);
  if (hit) return hit;
  try {
    const store = await $fetch<Record<string, { success?: boolean; data?: { name?: string } }>>(
      "https://store.steampowered.com/api/appdetails",
      { query: { appids: appId, filters: "basic", l: "turkish" }, timeout: 6_000 }
    );
    const name = String(store?.[String(appId)]?.data?.name || "").trim();
    if (name) await cacheSet(key, name, NAME_TTL_SEC).catch(() => {});
    return name;
  } catch {
    return "";
  }
}

/** Mağaza ekran görüntüsü (oyun içi, aydınlık): banner arka planı için; 7 gün önbellek. */
async function appShot(appId: number): Promise<string> {
  const key = `steam:appshot:v1:${appId}`;
  const hit = await cacheGet<string>(key).catch(() => null);
  if (hit != null) return hit;
  try {
    const store = await $fetch<Record<string, { data?: { screenshots?: { path_full?: string }[] } }>>(
      "https://store.steampowered.com/api/appdetails",
      { query: { appids: appId, filters: "screenshots" }, timeout: 6_000 }
    );
    const list = store?.[String(appId)]?.data?.screenshots || [];
    const url = String(list[1]?.path_full || list[0]?.path_full || "").split("?")[0];
    await cacheSet(key, url, NAME_TTL_SEC).catch(() => {});
    return url;
  } catch {
    return "";
  }
}

async function currentPlayers(appId: number): Promise<number | null> {
  try {
    const r = await $fetch<{ response?: { player_count?: number; result?: number } }>(
      "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/",
      { query: { appid: appId }, timeout: 5_000 }
    );
    return r?.response?.result === 1 ? Number(r.response.player_count) || 0 : null;
  } catch {
    return null;
  }
}

async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]!);
      }
    })
  );
  return out;
}

async function build(): Promise<TrendingPayload> {
  const [most, live] = await Promise.all([
    chart("GetMostPlayedGames"),
    chart("GetGamesByConcurrentPlayers").catch(() => [] as ChartRank[]),
  ]);
  if (!most.length) throw createError({ statusCode: 502, statusMessage: "steam_chart_empty" });

  const liveBy = new Map(live.map((r) => [Number(r.appid), r]));
  const base = most
    .filter((r) => Number(r.appid) > 0 && Number(r.rank) > 0 && !NOT_GAME_IDS.has(Number(r.appid)))
    .map((r) => {
      const appId = Number(r.appid);
      const rank = Number(r.rank);
      // Steam yeni girenlerde -1 döndürüyor → 0 (geçen hafta listede yoktu)
      const lw = Math.max(0, Number(r.last_week_rank) || 0);
      const l = liveBy.get(appId);
      return {
        rank,
        lastWeekRank: lw,
        appId,
        name: "",
        current: l?.concurrent_in_game != null ? Number(l.concurrent_in_game) : null,
        peakToday: Number(l?.peak_in_game ?? r.peak_in_game) || null,
        delta: lw > 0 ? lw - rank : null,
      } satisfies TrendingGame;
    })
    .sort((a, b) => a.rank - b.rank);

  // İsimleri önce çöz (oyun olmayanları elemek için), sonra listele
  const head = base.slice(0, TOP_N + 10);
  const byJump = (a: TrendingGame, b: TrendingGame) =>
    (b.delta ?? 1000) - (a.delta ?? 1000) || a.rank - b.rank;
  const riserPool = base
    .filter((g) => g.rank > 3 && (g.delta == null || g.delta >= 5))
    .sort(byJump);
  const candidates = [...new Map([...head, ...riserPool.slice(0, RISERS_N + 6)].map((g) => [g.appId, g])).values()];
  await pool(candidates, 5, async (g) => {
    g.name = await appName(g.appId);
  });
  const ok = (g: TrendingGame) => !!g.name && !NOT_GAMES.test(g.name);
  const top = head.filter(ok).slice(0, TOP_N);
  // Yükselenler: en az 5 sıra atlayan ya da yeni giren; ilk 3 hariç (zaten listede belli)
  const risers = riserPool.filter(ok).slice(0, RISERS_N);

  const all = [...new Map([...top, ...risers].map((g) => [g.appId, g])).values()];
  await pool(all, 5, async (g) => {
    if (g.current == null) g.current = await currentPlayers(g.appId);
  });

  const lead = risers.find(ok);
  if (lead) lead.shot = await appShot(lead.appId);

  const named = (list: TrendingGame[]) =>
    list.map((g) => all.find((x) => x.appId === g.appId)!).filter((g) => !!g.name);

  // Oyun olmayanlar elendi: liste sırası boşluksuz (1..20); ▲▼ Steam sırasına göre kalır
  return {
    generatedAt: new Date().toISOString(),
    top: named(top).map((g, i) => ({ ...g, position: i + 1 })),
    risers: named(risers),
  };
}

export default defineEventHandler(async (event) => {
  const fresh = wantsFresh(getQuery(event) as Record<string, unknown>);
  setHeader(event, "Cache-Control", "public, max-age=300, s-maxage=900, stale-while-revalidate=3600");
  const { data } = await cached<TrendingPayload>("trending:v5", TTL_SEC, build, { fresh });

  const counts =
    (await cacheGet<Record<string, { n: number; p: string[] }>>(SITE_PLAYER_COUNTS_KEY).catch(() => null)) || {};
  const withSite = (list: TrendingGame[]) =>
    list.map((g) => {
      const c = counts[String(g.appId)];
      return { ...g, siteCount: c?.n || 0, siteNames: c?.p || [] };
    });
  return { ...data, top: withSite(data.top), risers: withSite(data.risers) };
});
