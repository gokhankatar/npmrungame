import { createHash } from "node:crypto";
import { cacheGet, cacheSet } from "../../utils/infra/cache";

/**
 * Radar oyunları için PC mağaza fiyatları (Epic, GOG, Microsoft Store…)
 * Kaynak: IsThereAnyDeal API (ücretsiz anahtar: ITAD_API_KEY).
 * Body: { titles: string[], country?: "TR" }
 * Anahtar yoksa boş döner (enabled:false) — panel sadece Steam gösterir.
 *
 * ITAD limitini korumak için:
 *  1) Oyun BAŞINA paylaşılan cache (kullanıcıdan bağımsız) — 100 kişi aynı
 *     oyunu radara eklese de ITAD’a 6 saatte bir kez gider.
 *  2) Negatif cache — fiyatı olmayan / bulunamayan oyun 24 saat tekrar sorulmaz.
 *  3) Sadece cache’te olmayan oyunlar tek toplu istekle (lookup + prices) sorulur.
 *  4) Aynı anda gelen aynı oyun istekleri tek ITAD isteğini paylaşır.
 *  5) 429 / hata olursa devre kesici: bir süre ITAD’a gidilmez, eski veri (stale) döner.
 */

type ItadDeal = {
  shop?: { id?: number; name?: string };
  price?: { amount?: number; currency?: string };
  regular?: { amount?: number; currency?: string };
  cut?: number;
  url?: string;
};

type ItadPriceRow = { id?: string; deals?: ItadDeal[] };

export type RadarShopPrice = {
  shop: string;
  amount: number;
  regular: number | null;
  currency: string;
  cut: number;
  url: string | null;
};

type GameEntry = {
  /** Son başarılı sorgu zamanı (ms) */
  at: number;
  list: RadarShopPrice[];
};

/** Steam ayrıca doğrudan çekildiği için burada yok */
const SHOP_ALLOW = /epic|gog|microsoft|ubisoft|\bea\b|ea app|origin|battle\.net|blizzard/i;

/** Fiyat bulunduysa ne kadar taze sayılır */
const FRESH_SEC = 6 * 3600;
/** Fiyat bulunamadıysa (çıkmamış oyun vb.) tekrar sormadan önce bekle */
const EMPTY_SEC = 24 * 3600;
/** Cache’te ne kadar saklanır — ITAD çökse bile eski veriyi gösterebilmek için uzun */
const KEEP_SEC = 7 * 24 * 3600;
/** ITAD 429 / hata verirse bu kadar süre hiç istek atma */
const BREAKER_DEFAULT_MS = 60_000;
const MAX_TITLES = 24;

let blockedUntil = 0;
/** Aynı anda aynı oyun için tek ITAD isteği */
const inflight = new Map<string, Promise<GameEntry | null>>();

function titleKey(title: string, country: string) {
  const norm = title.toLowerCase().replace(/\s+/g, " ").trim();
  const h = createHash("sha1").update(norm).digest("hex").slice(0, 20);
  return `itad:game:${country}:${h}`;
}

function isFresh(entry: GameEntry) {
  const ttl = entry.list.length ? FRESH_SEC : EMPTY_SEC;
  return Date.now() - entry.at < ttl * 1000;
}

function tripBreaker(e: any) {
  const status = Number(e?.statusCode || e?.status || e?.response?.status || 0);
  const retryAfter = Number(e?.response?.headers?.get?.("retry-after") || 0);
  const ms =
    status === 429 && retryAfter > 0
      ? Math.min(retryAfter * 1000, 10 * 60_000)
      : BREAKER_DEFAULT_MS;
  blockedUntil = Date.now() + ms;
  console.warn("[itad] istek başarısız, devre kesici açık", { status, ms });
}

/** Cache’te olmayan oyunlar için ITAD: lookup + prices (toplam 2 istek) */
async function fetchFromItad(
  key: string,
  titles: string[],
  country: string
): Promise<Map<string, GameEntry>> {
  const out = new Map<string, GameEntry>();
  const now = Date.now();

  // 1) başlık → ITAD oyun id
  let ids: Record<string, string | null>;
  try {
    ids = await $fetch<Record<string, string | null>>(
      "https://api.isthereanydeal.com/lookup/id/title/v1",
      { method: "POST", query: { key }, body: titles, timeout: 15_000 }
    );
  } catch (e) {
    tripBreaker(e);
    return out;
  }

  const idToTitles = new Map<string, string[]>();
  for (const title of titles) {
    const id = ids?.[title];
    if (!id) {
      // ITAD tanımıyor → negatif cache
      out.set(title, { at: now, list: [] });
      continue;
    }
    const arr = idToTitles.get(id) || [];
    arr.push(title);
    idToTitles.set(id, arr);
  }
  if (!idToTitles.size) return out;

  // 2) fiyatlar
  let rows: ItadPriceRow[];
  try {
    rows = await $fetch<ItadPriceRow[]>(
      "https://api.isthereanydeal.com/games/prices/v3",
      {
        method: "POST",
        query: { key, country, deals: false, vouchers: false, capacity: 0 },
        body: [...idToTitles.keys()],
        timeout: 20_000,
      }
    );
  } catch (e) {
    tripBreaker(e);
    return out;
  }

  const byId = new Map<string, RadarShopPrice[]>();
  for (const row of rows || []) {
    const bestByShop = new Map<string, RadarShopPrice>();
    for (const d of row.deals || []) {
      const shop = String(d.shop?.name || "").trim();
      const amount = Number(d.price?.amount);
      if (!shop || !SHOP_ALLOW.test(shop) || !Number.isFinite(amount)) continue;
      const prev = bestByShop.get(shop);
      if (prev && prev.amount <= amount) continue;
      const regular = Number(d.regular?.amount);
      bestByShop.set(shop, {
        shop,
        amount,
        regular: Number.isFinite(regular) ? regular : null,
        currency: String(d.price?.currency || "TRY"),
        cut: Number(d.cut) || 0,
        url: d.url ? String(d.url) : null,
      });
    }
    byId.set(String(row.id || ""), [...bestByShop.values()]);
  }

  for (const [id, owners] of idToTitles) {
    const list = byId.get(id) || [];
    for (const t of owners) out.set(t, { at: now, list });
  }
  return out;
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const key = String(
    (config as any).itad_api_key || process.env.ITAD_API_KEY || ""
  ).trim();

  const body = await readBody<{ titles?: string[]; country?: string }>(event);
  const titles = [
    ...new Set(
      (Array.isArray(body?.titles) ? body!.titles : [])
        .map((t) => String(t || "").trim())
        .filter(Boolean)
    ),
  ].slice(0, MAX_TITLES);
  const country =
    String(body?.country || "TR").trim().toUpperCase().slice(0, 2) || "TR";

  if (!key || !titles.length) {
    return {
      success: true,
      data: { enabled: !!key, items: {} as Record<string, RadarShopPrice[]> },
    };
  }

  // Oyun başına cache oku
  const entries = new Map<string, GameEntry>();
  await Promise.all(
    titles.map(async (t) => {
      const hit = await cacheGet<GameEntry>(titleKey(t, country));
      if (hit && Array.isArray(hit.list)) entries.set(t, hit);
    })
  );

  const stale = titles.filter((t) => {
    const e = entries.get(t);
    return !e || !isFresh(e);
  });

  let cacheState: "hit" | "miss" | "stale" = "hit";

  if (stale.length) {
    cacheState = "miss";
    const waits: Promise<unknown>[] = [];
    const toFetch: string[] = [];

    for (const t of stale) {
      const k = titleKey(t, country);
      const running = inflight.get(k);
      if (running) {
        waits.push(
          running.then((e) => {
            if (e) entries.set(t, e);
          })
        );
      } else {
        toFetch.push(t);
      }
    }

    if (toFetch.length && Date.now() < blockedUntil) {
      // Devre kesici açık: ITAD’a gitme, eldeki (eski) veriyi göster
      cacheState = "stale";
    } else if (toFetch.length) {
      const batch = fetchFromItad(key, toFetch, country);
      for (const t of toFetch) {
        const k = titleKey(t, country);
        const p = batch
          .then(async (map) => {
            const e = map.get(t) || null;
            if (e) await cacheSet(k, e, KEEP_SEC);
            return e;
          })
          .finally(() => inflight.delete(k));
        inflight.set(k, p);
        waits.push(
          p.then((e) => {
            if (e) entries.set(t, e);
          })
        );
      }
    }

    await Promise.all(waits);
  }

  const items: Record<string, RadarShopPrice[]> = {};
  for (const t of titles) {
    const e = entries.get(t);
    if (e?.list.length) items[t] = e.list;
  }

  setHeader(event, "X-Cache", cacheState);
  return { success: true, data: { enabled: true, items } };
});
