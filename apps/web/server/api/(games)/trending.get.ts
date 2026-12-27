import { cached, cacheGet, cacheSet, wantsFresh } from "../../utils/infra/cache";
import { translateConfigured, translateToTurkish } from "../../utils/modules/translate/translateTr";
import { gameFacts, steamToIgdb } from "../../utils/modules/library/timeToBeat";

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
  /** Yalnızca haftanın yükseleni: türler (ilk 3) */
  genres?: string[];
  /** Yalnızca haftanın yükseleni: Steam kısa açıklaması (Türkçe); geniş ekranda gösterilir */
  summary?: string;
  /** Yalnızca haftanın yükseleni: Steam fiyatı (TRY); free: ücretsiz/demo, text: "₺249,00", discount: indirim % */
  price?: { free: boolean; text?: string; discount?: number };
  /**
   * Yalnızca haftanın yükseleni: arka plan trailer'ı (sessiz döngü).
   * hls her oyunda var (Safari yerel, diğerleri hls.js); mp4 yalnızca eski/doğrulanmış direkt dosya varsa (daha hafif yol).
   */
  trailer?: { hls: string; mp4?: string };
  /** Yalnızca yükselen: ana hikâye ortalama bitirme süresi (saat, IGDB); yoksa alanı sıra gösterir */
  beat?: { main: number };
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

/** Oyun adı + demo mu (Steam type==="demo"); demo'lar hero'ya alınmaz. */
type AppMeta = { name: string; demo: boolean };
async function appMeta(appId: number): Promise<AppMeta> {
  const key = `steam:appmeta:v1:${appId}`;
  const hit = await cacheGet<AppMeta>(key).catch(() => null);
  if (hit) return hit;
  try {
    const store = await $fetch<Record<string, { success?: boolean; data?: { name?: string; type?: string } }>>(
      "https://store.steampowered.com/api/appdetails",
      { query: { appids: appId, filters: "basic", l: "turkish" }, timeout: 6_000 }
    );
    const data = store?.[String(appId)]?.data;
    const name = String(data?.name || "").trim();
    const meta: AppMeta = { name, demo: String(data?.type || "").toLowerCase() === "demo" };
    if (name) await cacheSet(key, meta, NAME_TTL_SEC).catch(() => {});
    return meta;
  } catch {
    return { name: "", demo: false };
  }
}

type LeadExtra = { shot: string; genres: string[]; summary?: string; price?: { free: boolean; text?: string; discount?: number }; trailer?: { hls: string; mp4?: string } };

/** Steam'in İngilizce kısa açıklaması — Türkçe resmi metin var mı diye karşılaştırmak için */
async function appShortEn(appId: number): Promise<string> {
  try {
    const store = await $fetch<Record<string, { data?: { short_description?: string } }>>(
      "https://store.steampowered.com/api/appdetails",
      { query: { appids: appId, filters: "basic", l: "english" }, timeout: 6_000 }
    );
    return String(store?.[String(appId)]?.data?.short_description || "").trim();
  } catch {
    return "";
  }
}

/** Direkt mp4 hâlâ var mı (eski trailer'larda var, yenilerde yalnızca HLS); kısa HEAD, hata = yok say */
async function mp4Exists(url: string): Promise<boolean> {
  try {
    const r = await $fetch.raw(url, { method: "HEAD", timeout: 5_000 });
    return r.status >= 200 && r.status < 300;
  } catch {
    return false;
  }
}

/**
 * Haftanın yükseleni için zengin banner verisi: ekran görüntüsü + türler + arka plan trailer'ı.
 * Trailer düz mp4/webm (Steam CDN, movie id'den kurulur) — sessiz döngü için <video>'da oynar.
 * Tek appdetails isteği, 7 gün önbellek.
 */
async function appLead(appId: number): Promise<LeadExtra> {
  const key = `steam:applead:v6:${appId}`;
  const hit = await cacheGet<LeadExtra>(key).catch(() => null);
  if (hit) return hit;
  try {
    const store = await $fetch<
      Record<
        string,
        {
          data?: {
            name?: string;
            short_description?: string;
            screenshots?: { path_full?: string }[];
            movies?: { id?: number | string; highlight?: boolean; hls_h264?: string }[];
            genres?: { description?: string }[];
            is_free?: boolean;
            price_overview?: { final_formatted?: string; discount_percent?: number };
          };
        }
      >
    >("https://store.steampowered.com/api/appdetails", {
      query: { appids: appId, filters: "basic,screenshots,movies,genres,price_overview", cc: "tr", l: "turkish" },
      timeout: 7_000,
    });
    const data = store?.[String(appId)]?.data;
    const shots = data?.screenshots || [];
    const shot = String(shots[1]?.path_full || shots[0]?.path_full || "").split("?")[0] || "";
    const genres = (data?.genres || []).map((g) => String(g.description || "").trim()).filter(Boolean).slice(0, 3);
    // Steam Türkçe metin yoksa İngilizceye düşer: İngilizcesiyle aynıysa modelle Türkçeye çevir (IGDB özetlerindeki gibi).
    const rawTr = String(data?.short_description || "").trim();
    let summary = rawTr.replace(/\s+/g, " ").trim().slice(0, 240);
    if (rawTr && translateConfigured()) {
      const rawEn = await appShortEn(appId);
      if (rawEn && rawEn === rawTr) {
        const out = await translateToTurkish([
          { id: "s", text: rawEn, about: `oyun: ${data?.name || ""} (kısa tanıtım)` },
        ]).catch(() => new Map<string, string>());
        const trd = out.get("s");
        if (trd) summary = trd.replace(/\s+/g, " ").trim().slice(0, 240);
      }
    }
    const po = data?.price_overview;
    const price: LeadExtra["price"] = data?.is_free
      ? { free: true }
      : po?.final_formatted
        ? { free: false, text: String(po.final_formatted), ...(po.discount_percent ? { discount: po.discount_percent } : {}) }
        : undefined;
    const mv = data?.movies || [];
    const pick = mv.find((m) => m.highlight) || mv[0];
    const mid = pick?.id != null ? String(pick.id) : "";
    const hls = String(pick?.hls_h264 || "").trim();
    let trailer: { hls: string; mp4?: string } | undefined;
    if (hls) {
      const mp4 = `https://cdn.cloudflare.steamstatic.com/steam/apps/${mid}/movie480.mp4`;
      trailer = (await mp4Exists(mp4)) ? { hls, mp4 } : { hls };
    }
    const extra: LeadExtra = { shot, genres, ...(summary ? { summary } : {}), ...(price ? { price } : {}), ...(trailer ? { trailer } : {}) };
    await cacheSet(key, extra, NAME_TTL_SEC).catch(() => {});
    return extra;
  } catch {
    return { shot: "", genres: [] };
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
    .map((r): TrendingGame => {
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
      };
    })
    .sort((a, b) => a.rank - b.rank);

  // İsimleri önce çöz (oyun olmayanları elemek için), sonra listele
  const head = base.slice(0, TOP_N + 10);
  const byJump = (a: TrendingGame, b: TrendingGame) =>
    (b.delta ?? 1000) - (a.delta ?? 1000) || a.rank - b.rank;
  const riserPool = base
    .filter((g) => g.rank > 3 && (g.delta == null || g.delta >= 5))
    .sort(byJump);
  const candidates = [...new Map([...head, ...riserPool.slice(0, RISERS_N + 10)].map((g) => [g.appId, g])).values()];
  const demoBy = new Map<number, boolean>();
  await pool(candidates, 5, async (g) => {
    const m = await appMeta(g.appId);
    g.name = m.name;
    demoBy.set(g.appId, m.demo);
  });
  const ok = (g: TrendingGame) => !!g.name && !NOT_GAMES.test(g.name);
  const top = head.filter(ok).slice(0, TOP_N);
  // Yükselenler: en az 5 sıra atlayan ya da yeni giren; ilk 3 hariç. Demo'lar hero'ya alınmaz (Keşfet'te öne çıkmasın).
  const okRiser = (g: TrendingGame) => ok(g) && !demoBy.get(g.appId);
  const risers = riserPool.filter(okRiser).slice(0, RISERS_N);

  const all = [...new Map([...top, ...risers].map((g) => [g.appId, g])).values()];
  await pool(all, 5, async (g) => {
    if (g.current == null) g.current = await currentPlayers(g.appId);
  });

  // Sinema banner'ı tüm yükselenleri dönüyor: her birine poster/trailer/özet/fiyat (appdetails 7 gün önbellekli)
  await pool(risers.filter(ok), 3, async (g) => {
    const ex = await appLead(g.appId);
    g.shot = ex.shot;
    g.genres = ex.genres;
    if (ex.summary) g.summary = ex.summary;
    if (ex.price) g.price = ex.price;
    if (ex.trailer) g.trailer = ex.trailer;
  });

  // Ana hikâye bitirme süresi (IGDB, kalıcı önbellekli); yalnızca hikâyeli oyunlarda
  try {
    const steamMap = await steamToIgdb(risers.map((g) => g.appId));
    const facts = await gameFacts([...new Set(steamMap.values())]);
    for (const g of risers) {
      const igId = steamMap.get(g.appId);
      const f = igId ? facts.get(igId) : undefined;
      if (f?.kind === "story" && f.ttb?.main) g.beat = { main: f.ttb.main };
    }
  } catch {
    /* süre yoksa banner sırayı gösterir */
  }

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
  const { data } = await cached<TrendingPayload>("trending:v10", TTL_SEC, build, { fresh });

  const counts =
    (await cacheGet<Record<string, { n: number; p: string[] }>>(SITE_PLAYER_COUNTS_KEY).catch(() => null)) || {};
  const withSite = (list: TrendingGame[]) =>
    list.map((g) => {
      const c = counts[String(g.appId)];
      return { ...g, siteCount: c?.n || 0, siteNames: c?.p || [] };
    });
  return { ...data, top: withSite(data.top), risers: withSite(data.risers) };
});
