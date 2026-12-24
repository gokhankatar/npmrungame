import { cacheGet, cacheSet } from "../../infra/cache";

export function requireSteamApiKey() {
  const config = useRuntimeConfig();
  const key = String(config.steam_web_api_key || "").trim();
  if (!key) {
    throw createError({
      statusCode: 500,
      statusMessage: "Steam API key yapılandırılmamış",
      data: { message: ".env içinde STEAM_WEB_API_KEY eksik." },
    });
  }
  return key;
}

export function requireSteamId(raw: unknown) {
  const steamId = String(raw || "").trim();
  if (!/^\d{17}$/.test(steamId)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Geçersiz steamId",
      data: { message: "17 haneli SteamID64 gerekli." },
    });
  }
  return steamId;
}

export async function steamGet<T>(
  path: string,
  params: Record<string, string | number | boolean>
): Promise<T> {
  const key = requireSteamApiKey();
  try {
    return await $fetch<T>(`https://api.steampowered.com${path}`, {
      params: { key, format: "json", ...params },
      timeout: 12_000,
    });
  } catch (error: any) {
    const status = Number(error?.statusCode || error?.response?.status || 0);
    if (status === 401 || status === 403) {
      throw createError({
        statusCode: status || 401,
        statusMessage: "Steam API anahtarı reddedildi",
        data: {
          message:
            "STEAM_WEB_API_KEY geçersiz veya iptal edilmiş. https://steamcommunity.com/dev/apikey adresinden yeni anahtar alıp .env’e yazın ve sunucuyu yeniden başlatın.",
        },
      });
    }
    throw error;
  }
}

/** Klasik CDN — eski oyunlarda çalışır; yenilerde hash’li store asset gerekir */
const STEAM_CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps";

export function steamHeaderUrl(appId: number | string) {
  return `${STEAM_CDN}/${appId}/header.jpg`;
}

export function steamLibraryHeroUrl(appId: number | string) {
  return `${STEAM_CDN}/${appId}/library_hero.jpg`;
}

export function steamCapsuleUrl(appId: number | string) {
  return `${STEAM_CDN}/${appId}/capsule_231x87.jpg`;
}

export function steamIconUrl(appId: number | string, hash?: string | null) {
  if (!hash) return null;
  return `https://media.steampowered.com/steamcommunity/public/images/apps/${appId}/${hash}.jpg`;
}

/**
 * Kart kapak adayları (sırayla dene).
 * Not: 2024+ bazı oyunlarda klasik header.jpg yok; store `header_image` (hash’li) gerekir.
 */
export function steamLibraryPortraitUrl(appId: number | string) {
  return `${STEAM_CDN}/${appId}/library_600x900.jpg`;
}

export function steamCoverCandidates(
  appId: number | string,
  opts?: { iconHash?: string | null; storeHeaderUrl?: string | null }
) {
  // Önce yatay (header/hero) — recent/wishlist kartları 16:9; portrait sonda
  const list = [
    opts?.storeHeaderUrl || "",
    steamHeaderUrl(appId),
    steamLibraryHeroUrl(appId),
    steamCapsuleUrl(appId),
    `${STEAM_CDN}/${appId}/capsule_616x353.jpg`,
    steamLibraryPortraitUrl(appId),
    steamIconUrl(appId, opts?.iconHash) || "",
  ].filter(Boolean);
  return [...new Set(list)];
}

const STEAM_STORE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const STEAM_STORE_HEADERS = {
  "User-Agent": STEAM_STORE_UA,
  Accept: "application/json,text/plain,*/*",
  "Accept-Language": "tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7",
  Referer: "https://store.steampowered.com/",
};

/** Store appdetails — hash’li gerçek kapak URL’si */
export async function fetchSteamStoreHeader(
  appId: number | string
): Promise<string | null> {
  try {
    const data = await $fetch<Record<string, any>>(
      "https://store.steampowered.com/api/appdetails",
      {
        params: { appids: String(appId), filters: "basic" },
        timeout: 8_000,
        headers: STEAM_STORE_HEADERS,
      }
    );
    const row = data?.[String(appId)]?.data;
    const url =
      row?.header_image ||
      row?.capsule_image ||
      row?.capsule_imagev5 ||
      null;
    return typeof url === "string" && url ? url : null;
  } catch {
    return null;
  }
}

export type SteamArt = { header: string; poster: string };

export function artOf(it: Record<string, any>): SteamArt {
  const a = it.assets || {};
  const url = (file: unknown) =>
    file && a.asset_url_format
      ? `https://shared.akamai.steamstatic.com/store_item_assets/${String(a.asset_url_format).replace("${FILENAME}", String(file))}`
      : "";
  return { header: url(a.header), poster: url(a.library_capsule_2x || a.library_capsule) };
}

export type SteamGameHit = SteamArt & { appId: number; name: string };

/** Oyun adıyla Steam araması (yalnızca oyunlar; DLC ve müzik gelmez) */
export async function searchSteamGames(term: string, max = 8): Promise<SteamGameHit[]> {
  const input = {
    query_name: "search",
    search_term: term,
    max_results: max,
    context: { language: "english", country_code: "TR" },
    filters: { type_filters: { include_games: true } },
    data_request: { include_assets: true },
  };
  const r = await $fetch<{ response?: { store_items?: Record<string, any>[] } }>(
    "https://api.steampowered.com/IStoreQueryService/SearchSuggestions/v1/",
    { query: { input_json: JSON.stringify(input) }, timeout: 8_000, retry: 0 }
  );
  return (r?.response?.store_items || [])
    .filter((it) => it.appid && it.name && !it.type)
    .map((it) => ({ appId: Number(it.appid), name: String(it.name), ...artOf(it) }));
}

/**
 * Yatay kapak + dikey poster (hash'li gerçek adresler), 50'şerli.
 * api.steampowered.com kullanır: mağaza adresi sunucuda 403 verebiliyor.
 */
export async function fetchSteamArt(appIds: number[]): Promise<Map<number, SteamArt>> {
  const out = new Map<number, SteamArt>();
  for (let i = 0; i < appIds.length; i += 50) {
    const input = {
      ids: appIds.slice(i, i + 50).map((appid) => ({ appid })),
      context: { language: "english", country_code: "TR" },
      data_request: { include_assets: true },
    };
    try {
      const r = await $fetch<{ response?: { store_items?: Record<string, any>[] } }>(
        "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
        { query: { input_json: JSON.stringify(input) }, timeout: 8_000, retry: 0 }
      );
      for (const it of r?.response?.store_items || []) {
        out.set(Number(it.appid), artOf(it));
      }
    } catch {
      /* görsel gelmezse çağıran yedeğini kullanır */
    }
  }
  return out;
}

const ART_TTL_SEC = 7 * 24 * 3600;
const artKey = (appId: number) => `steam:art:v1:${appId}`;

/**
 * Gerçek (hash'li) yatay kapak adresleri; yoksa klasik header.jpg.
 * Klasik adres yeni çıkan oyunlarda yok (görsel kırık gelir). 7 gün önbellekte.
 */
export async function steamHeadersFor(appIds: number[]): Promise<Map<number, string>> {
  const ids = [...new Set(appIds.filter((n) => Number.isInteger(n) && n > 0))];
  const out = new Map<number, string>();
  const missing: number[] = [];
  await Promise.all(
    ids.map(async (id) => {
      const hit = await cacheGet<string>(artKey(id)).catch(() => null);
      if (hit) out.set(id, hit);
      else missing.push(id);
    })
  );
  if (missing.length) {
    const art = await fetchSteamArt(missing);
    await Promise.all(
      missing.map(async (id) => {
        const real = art.get(id)?.header;
        out.set(id, real || steamHeaderUrl(id));
        if (real) await cacheSet(artKey(id), real, ART_TTL_SEC).catch(() => {});
      })
    );
  }
  return out;
}

export type SteamStorePrice = {
  appId: number;
  name: string | null;
  currency: string | null;
  /** kuruş/cent cinsinden final fiyat (Steam final) */
  final: number | null;
  initial: number | null;
  discountPct: number;
  isFree: boolean;
  headerUrl: string | null;
};

function currencyFromFormattedPrice(formatted: unknown): string | null {
  const s = String(formatted || "");
  if (!s) return null;
  if (s.includes("₺") || /TL|TRY/i.test(s)) return "TRY";
  if (s.includes("$") || /USD/i.test(s)) return "USD";
  if (s.includes("€") || /EUR/i.test(s)) return "EUR";
  if (s.includes("£") || /GBP/i.test(s)) return "GBP";
  return null;
}

function centsFromSteamField(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.round(raw);
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

/**
 * Web API IStoreBrowseService/GetItems — store.steampowered.com Akamai 403
 * engelinde de çalışır (api.steampowered.com + STEAM_WEB_API_KEY).
 */
export async function fetchSteamStorePrices(
  appIds: Array<number | string>,
  opts?: { cc?: string; lang?: string; concurrency?: number }
): Promise<SteamStorePrice[]> {
  const ids = [...new Set(appIds.map(Number).filter((n) => n > 0))];
  if (!ids.length) return [];

  const key = requireSteamApiKey();
  const cc = (opts?.cc || "TR").toUpperCase().slice(0, 2);
  const lang = opts?.lang || "turkish";
  const out: SteamStorePrice[] = [];
  const chunk = 25;

  for (let i = 0; i < ids.length; i += chunk) {
    const batch = ids.slice(i, i + chunk);
    const input = {
      ids: batch.map((appid) => ({ appid })),
      context: { language: lang, country_code: cc },
      data_request: { include_all_purchase_options: true },
    };
    try {
      const data = await $fetch<{
        response?: { store_items?: Array<Record<string, any>> };
      }>("https://api.steampowered.com/IStoreBrowseService/GetItems/v1/", {
        params: {
          key,
          input_json: JSON.stringify(input),
        },
        timeout: 20_000,
      });

      for (const it of data?.response?.store_items || []) {
        const appId = Number(it.appid || 0);
        if (!appId) continue;
        const isFree = !!it.is_free;
        const best = it.best_purchase_option || null;
        const final = centsFromSteamField(best?.final_price_in_cents);
        const initial =
          centsFromSteamField(
            best?.original_price_in_cents ?? best?.initial_price_in_cents
          ) ?? final;
        const discountPct =
          typeof best?.discount_pct === "number"
            ? best.discount_pct
            : typeof best?.discount_percent === "number"
              ? best.discount_percent
              : 0;
        const currency =
          currencyFromFormattedPrice(best?.formatted_final_price) ||
          (cc === "TR" ? "TRY" : cc) ||
          "USD";

        out.push({
          appId,
          name: typeof it.name === "string" ? it.name : null,
          currency: final != null ? currency : isFree ? currency : null,
          final: final != null ? final : isFree ? 0 : null,
          initial: initial != null ? initial : isFree ? 0 : null,
          discountPct,
          isFree,
          headerUrl: null,
        });
      }
    } catch {
      // batch fail → sonraki chunk
    }
  }

  // Eksik kalanlar için eski store appdetails (çoğu IP’de 403)
  const have = new Set(out.map((r) => r.appId));
  const missing = ids.filter((id) => !have.has(id));
  if (missing.length) {
    const concurrency = Math.max(1, Math.min(opts?.concurrency || 3, 5));
    for (let i = 0; i < missing.length; i += concurrency) {
      const batch = missing.slice(i, i + concurrency);
      const rows = await Promise.all(
        batch.map((id) => fetchSteamStorePriceAppdetails(id, opts))
      );
      for (const row of rows) {
        if (row) out.push(row);
      }
    }
  }

  return out;
}

/** Store appdetails — fiyat + indirim (+ opsiyonel kapak); Akamai sık 403 verir */
async function fetchSteamStorePriceAppdetails(
  appId: number | string,
  opts?: { cc?: string; lang?: string }
): Promise<SteamStorePrice | null> {
  const id = Number(appId);
  if (!Number.isFinite(id) || id <= 0) return null;
  try {
    const data = await $fetch<Record<string, any>>(
      "https://store.steampowered.com/api/appdetails",
      {
        params: {
          appids: String(id),
          cc: opts?.cc || "TR",
          l: opts?.lang || "turkish",
        },
        timeout: 8_000,
        headers: STEAM_STORE_HEADERS,
      }
    );
    const pack = data?.[String(id)];
    if (!pack?.success || !pack.data) return null;
    const row = pack.data;
    const po = row.price_overview;
    const isFree = !!row.is_free || (!po && row.type === "game");
    return {
      appId: id,
      name: typeof row.name === "string" ? row.name : null,
      currency: po?.currency || null,
      final: typeof po?.final === "number" ? po.final : isFree ? 0 : null,
      initial: typeof po?.initial === "number" ? po.initial : isFree ? 0 : null,
      discountPct:
        typeof po?.discount_percent === "number" ? po.discount_percent : 0,
      isFree,
      headerUrl:
        (typeof row.header_image === "string" && row.header_image) || null,
    };
  } catch {
    return null;
  }
}

/** Tekil fiyat (browse batch üzerinden) */
export async function fetchSteamStorePrice(
  appId: number | string,
  opts?: { cc?: string; lang?: string }
): Promise<SteamStorePrice | null> {
  const rows = await fetchSteamStorePrices([appId], opts);
  return rows[0] || null;
}

export function normalizeSteamSearchName(name: string) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/™|®|©/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Mağaza adındaki sürüm ekleri (normalize edilmiş) — strict eşleşmede kabul edilir */
const STEAM_EDITION_SUFFIX =
  /^((goty|game of the year|deluxe|complete|definitive|ultimate|gold|standard|digital deluxe|enhanced|director s cut|directors cut|remastered|anniversary)( edition)?|edition)$/;

/** Store search → en yakın appId (PSN isimlerinden fiyat tahmini için) */
export async function searchSteamStoreAppId(
  term: string,
  opts?: { cc?: string; strict?: boolean }
): Promise<number | null> {
  const q = String(term || "").trim();
  if (q.length < 2) return null;
  const cc = (opts?.cc || "TR").toUpperCase().slice(0, 2);
  try {
    const data = await $fetch<{
      items?: Array<{ id?: number; type?: string; name?: string }>;
    }>("https://store.steampowered.com/api/storesearch/", {
      params: { term: q, cc, l: "turkish" },
      timeout: 8_000,
      headers: STEAM_STORE_HEADERS,
    });
    const items = (data?.items || []).filter(
      (i) => i.type === "app" && Number(i.id) > 0
    );
    if (!items.length) return null;
    const nq = normalizeSteamSearchName(q);
    const exact = items.find(
      (i) => normalizeSteamSearchName(String(i.name || "")) === nq
    );
    if (exact?.id) return Number(exact.id);
    // strict: birebir ad, ya da aynı ad + yalnızca sürüm eki ("- GOTY Edition" vb.)
    if (opts?.strict) {
      const edition = items.find((i) => {
        const n = normalizeSteamSearchName(String(i.name || ""));
        if (!n.startsWith(nq + " ")) return false;
        return STEAM_EDITION_SUFFIX.test(n.slice(nq.length).trim());
      });
      return edition?.id ? Number(edition.id) : null;
    }
    const contains = items.find((i) => {
      const n = normalizeSteamSearchName(String(i.name || ""));
      return n.includes(nq) || nq.includes(n);
    });
    if (contains?.id) return Number(contains.id);
    return Number(items[0].id);
  } catch {
    return null;
  }
}

/**
 * Oyun adlarından Steam TR fiyat tahmini (PSN kütüphane değeri vb.).
 * Max 24 isim; concurrency sınırlı.
 */
export async function estimateSteamPricesByNames(
  names: string[],
  opts?: { cc?: string; concurrency?: number }
): Promise<{
  currency: string;
  items: Array<{
    query: string;
    appId: number | null;
    name: string | null;
    final: number | null;
    initial: number | null;
    currency: string | null;
  }>;
  priced: number;
  scanned: number;
  totalFinal: number;
  totalInitial: number;
}> {
  const cc = (opts?.cc || "TR").toUpperCase().slice(0, 2);
  const unique = [
    ...new Set(
      names
        .map((n) => String(n || "").trim())
        .filter((n) => n.length >= 2)
    ),
  ].slice(0, 24);

  const concurrency = Math.max(1, Math.min(opts?.concurrency || 3, 4));
  const resolved: Array<{ query: string; appId: number | null }> = [];
  const queue = [...unique];

  async function worker() {
    while (queue.length) {
      const query = queue.shift();
      if (!query) return;
      const appId = await searchSteamStoreAppId(query, { cc });
      resolved.push({ query, appId });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, unique.length || 1) }, () =>
      worker()
    )
  );

  const appIds = [
    ...new Set(resolved.map((r) => r.appId).filter((id): id is number => !!id)),
  ];
  const prices = appIds.length
    ? await fetchSteamStorePrices(appIds, { cc, concurrency: 5 })
    : [];
  const byApp = new Map(prices.map((p) => [p.appId, p]));

  let totalFinal = 0;
  let totalInitial = 0;
  let priced = 0;
  const items = resolved.map((r) => {
    const row = r.appId != null ? byApp.get(r.appId) : undefined;
    const final = row?.final ?? null;
    const initial = row?.initial ?? final;
    if (final != null) {
      priced += 1;
      totalFinal += final;
      totalInitial += initial ?? final;
    }
    return {
      query: r.query,
      appId: r.appId,
      name: row?.name ?? null,
      final,
      initial,
      currency: row?.currency ?? null,
    };
  });

  return {
    currency: prices.find((p) => p.currency)?.currency || cc,
    items,
    priced,
    scanned: unique.length,
    totalFinal,
    totalInitial,
  };
}
