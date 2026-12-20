import { sharedFetch } from "~/utils/common/sharedFetch";
import {
  extractSteamAppId,
  formatSteamMoney,
  namesLikelyMatch,
} from "~/utils/platforms/steamMatch";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";

/** Kartta gösterilecek tek bir mağaza fiyatı */
export type RadarStorePrice = {
  /** steam | epic | gog | microsoft | psn | … */
  store: string;
  label: string;
  finalText: string;
  /** İndirim varsa üstü çizili liste fiyatı */
  initialText: string | null;
  discountPct: number;
  url: string | null;
  /** Karşılaştırma için TL değeri (bilinmiyorsa null) */
  amountTry: number | null;
  /** USD fiyatı güncel kurla TL’ye çevrildiyse true */
  approx: boolean;
  /** Çeviride kullanılan 1 USD = ? TL */
  fxRate: number | null;
};

type StorePriceRow = {
  appId: number;
  final: number | null;
  initial: number | null;
  currency: string | null;
  discountPct: number;
  isFree: boolean;
};

type EstimateRow = {
  query: string;
  appId: number | null;
  name: string | null;
  final: number | null;
  initial: number | null;
  currency: string | null;
};

type ShopPrice = {
  shop: string;
  amount: number;
  regular: number | null;
  currency: string;
  cut: number;
  url: string | null;
};

type PsnWishItem = {
  productId: string;
  name: string;
  discountPct: number;
  basePrice: string | null;
  discountedPrice: string | null;
};

export function radarGameKey(item: any) {
  return String(
    item?.firestoreId || item?.id || item?.steamAppId || item?.name || ""
  );
}

function shopKind(shop: string) {
  const s = shop.toLowerCase();
  if (s.includes("epic")) return { store: "epic", label: "Epic" };
  if (s.includes("gog")) return { store: "gog", label: "GOG" };
  if (s.includes("microsoft")) return { store: "microsoft", label: "Xbox / MS" };
  if (s.includes("ubisoft")) return { store: "ubisoft", label: "Ubisoft" };
  if (s.includes("battle") || s.includes("blizzard"))
    return { store: "battlenet", label: "Battle.net" };
  if (s.includes("ea") || s.includes("origin"))
    return { store: "ea", label: "EA app" };
  return { store: s.replace(/\W+/g, ""), label: shop };
}

/** Frankfurter (ücretsiz) 1 USD = ? TRY — oturum boyunca bir kez çekilir */
let usdTryPromise: Promise<number | null> | null = null;
function getUsdTry(): Promise<number | null> {
  if (!usdTryPromise) {
    usdTryPromise = sharedFetch<{ success?: boolean; data?: { rate?: number } | null }>(
      "/api/fx/usd-try"
    )
      .then((fx) => {
        const rate = fx?.success && fx.data?.rate ? Number(fx.data.rate) : null;
        return rate && rate > 0 ? rate : null;
      })
      .catch(() => null);
    // Başarısız olursa bir sonraki denemede tekrar dene
    usdTryPromise.then((r) => {
      if (!r) usdTryPromise = null;
    });
  }
  return usdTryPromise;
}

/** USD ise TL'ye çevirir (kur varsa), değilse olduğu gibi biçimlendirir */
function toTryMoney(
  cents: number,
  currency: string | null | undefined,
  usdTry: number | null
) {
  const cur = (currency || "TRY").toUpperCase();
  if ((cur === "USD" || cur === "US") && usdTry) {
    const tl = (cents / 100) * usdTry;
    return `≈ ${tl.toLocaleString(dateLocale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} TL`;
  }
  if (cur === "TRY" || cur === "TL") {
    return `${(cents / 100).toLocaleString(dateLocale(), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} TL`;
  }
  return formatSteamMoney(cents, cur);
}

/** Fiyatın TL karşılığı + çeviri bilgisi (sıralama / "en uygun" / tooltip için) */
function priceMeta(
  cents: number,
  currency: string | null | undefined,
  usdTry: number | null
): Pick<RadarStorePrice, "amountTry" | "approx" | "fxRate"> {
  const cur = (currency || "TRY").toUpperCase();
  if ((cur === "USD" || cur === "US") && usdTry) {
    return { amountTry: (cents / 100) * usdTry, approx: true, fxRate: usdTry };
  }
  if (cur === "TRY" || cur === "TL") {
    return { amountTry: cents / 100, approx: false, fxRate: null };
  }
  return { amountTry: null, approx: false, fxRate: null };
}

/** "2.999,00 TL" → 2999 (okunamazsa null) */
function parseTrPrice(text: string | null | undefined): number | null {
  const m = String(text || "").match(/[\d.,]+/);
  if (!m) return null;
  const n = Number(m[0].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Radar oyunları için mağaza fiyatları.
 * - Steam (TR): appId veya isim araması
 * - Epic / GOG / Microsoft Store…: IsThereAnyDeal (ITAD_API_KEY varsa)
 * - PlayStation Store: PSN bağlıysa ve oyun PSN istek listesindeyse
 */
export function useRadarPrices(games: Readonly<Ref<any[]>>) {
  const prices = ref<Record<string, RadarStorePrice[]>>({});
  const loading = ref(false);
  const loaded = new Set<string>();
  let seq = 0;

  const { linked: psnLinked, authBody, persistRefreshed } = usePsnAuth();
  let psnWishlist: PsnWishItem[] | null = null;

  async function loadPsnWishlist(): Promise<PsnWishItem[]> {
    if (psnWishlist) return psnWishlist;
    psnWishlist = [];
    if (!psnLinked.value || !authBody().accessToken) return psnWishlist;
    try {
      const res = await $fetch<{
        data?: { items?: PsnWishItem[] };
        refreshedToken?: any;
      }>("/api/psn/wishlist", {
        method: "POST",
        body: { ...authBody(), limit: 48 },
      });
      await persistRefreshed(res?.refreshedToken);
      psnWishlist = res?.data?.items || [];
    } catch {
      psnWishlist = [];
    }
    return psnWishlist;
  }

  function push(
    next: Record<string, RadarStorePrice[]>,
    key: string,
    row: RadarStorePrice
  ) {
    const arr = next[key] || [];
    if (arr.some((r) => r.store === row.store)) return;
    next[key] = [...arr, row];
  }

  async function loadSteam(list: any[], next: Record<string, RadarStorePrice[]>) {
    const usdTry = await getUsdTry();
    const byAppId = new Map<number, any[]>();
    const noAppId: any[] = [];
    for (const g of list) {
      const id = extractSteamAppId(g);
      if (id) {
        const arr = byAppId.get(id) || [];
        arr.push(g);
        byAppId.set(id, arr);
      } else {
        noAppId.push(g);
      }
    }

    if (byAppId.size) {
      const res = await sharedFetch<{ data?: { items?: StorePriceRow[] } }>(
        "/api/steam/store-prices",
        {
          query: { appIds: [...byAppId.keys()].slice(0, 48).join(","), cc: "TR" },
        }
      ).catch(() => null);
      for (const row of res?.data?.items || []) {
        if (row.final == null) continue;
        const currency = row.currency || "TRY";
        for (const g of byAppId.get(row.appId) || []) {
          push(next, radarGameKey(g), {
            store: "steam",
            label: "Steam",
            finalText: row.isFree
              ? tt("Ücretsiz")
              : toTryMoney(row.final, currency, usdTry),
            initialText:
              row.discountPct > 0
                ? toTryMoney(row.initial ?? row.final, currency, usdTry)
                : null,
            discountPct: row.discountPct || 0,
            url: `https://store.steampowered.com/app/${row.appId}`,
            ...(row.isFree
              ? { amountTry: 0, approx: false, fxRate: null }
              : priceMeta(row.final, currency, usdTry)),
          });
        }
      }
    }

    if (noAppId.length) {
      const names = [...new Set(noAppId.map((g) => String(g.name).trim()))].slice(
        0,
        24
      );
      const res = await $fetch<{ data?: { items?: EstimateRow[] } }>(
        "/api/steam/estimate-by-names",
        { method: "POST", body: { names, cc: "TR" } }
      ).catch(() => null);
      for (const row of res?.data?.items || []) {
        if (!row.appId || row.final == null) continue;
        // Yanlış oyuna fiyat göstermemek için isim eşleşmesini doğrula
        if (row.name && !namesLikelyMatch(row.query, row.name)) continue;
        const initial = row.initial ?? row.final;
        const discountPct =
          initial > row.final
            ? Math.round(((initial - row.final) / initial) * 100)
            : 0;
        const currency = row.currency || "TRY";
        for (const g of noAppId) {
          if (String(g.name).trim() !== row.query) continue;
          push(next, radarGameKey(g), {
            store: "steam",
            label: "Steam",
            finalText:
              row.final === 0 ? tt("Ücretsiz") : toTryMoney(row.final, currency, usdTry),
            initialText:
              discountPct > 0 ? toTryMoney(initial, currency, usdTry) : null,
            discountPct,
            url: `https://store.steampowered.com/app/${row.appId}`,
            ...(row.final === 0
              ? { amountTry: 0, approx: false, fxRate: null }
              : priceMeta(row.final, currency, usdTry)),
          });
        }
      }
    }
  }

  async function loadShops(list: any[], next: Record<string, RadarStorePrice[]>) {
    const titles = [...new Set(list.map((g) => String(g.name).trim()))].slice(0, 24);
    if (!titles.length) return;
    const res = await $fetch<{
      data?: { enabled?: boolean; items?: Record<string, ShopPrice[]> };
    }>("/api/radar/store-prices", {
      method: "POST",
      body: { titles, country: "TR" },
    }).catch(() => null);
    const items = res?.data?.items || {};
    const usdTry = await getUsdTry();
    for (const g of list) {
      const rows = items[String(g.name).trim()] || [];
      for (const r of rows) {
        const kind = shopKind(r.shop);
        push(next, radarGameKey(g), {
          store: kind.store,
          label: kind.label,
          finalText: r.amount === 0
              ? tt("Ücretsiz")
              : toTryMoney(Math.round(r.amount * 100), r.currency, usdTry),
          initialText:
            r.cut > 0 && r.regular != null
              ? toTryMoney(Math.round(r.regular * 100), r.currency, usdTry)
              : null,
          discountPct: r.cut || 0,
          url: r.url,
          ...(r.amount === 0
            ? { amountTry: 0, approx: false, fxRate: null }
            : priceMeta(Math.round(r.amount * 100), r.currency, usdTry)),
        });
      }
    }
  }

  async function loadPsn(list: any[], next: Record<string, RadarStorePrice[]>) {
    const wishlist = await loadPsnWishlist();
    if (!wishlist.length) return;
    for (const g of list) {
      const hit = wishlist.find((w) => namesLikelyMatch(String(g.name), w.name));
      if (!hit) continue;
      const finalText = hit.discountedPrice || hit.basePrice;
      if (!finalText) continue;
      push(next, radarGameKey(g), {
        store: "psn",
        label: "PS Store",
        finalText,
        initialText:
          hit.discountPct > 0 && hit.discountedPrice ? hit.basePrice : null,
        discountPct: hit.discountPct || 0,
        url: null,
        amountTry: parseTrPrice(finalText),
        approx: false,
        fxRate: null,
      });
    }
  }

  async function load() {
    const list = (games.value || []).filter(
      (g) => g?.name && !loaded.has(radarGameKey(g))
    );
    if (!list.length) return;
    const run = ++seq;
    loading.value = true;

    try {
      const next: Record<string, RadarStorePrice[]> = {};
      await Promise.all([
        loadSteam(list, next).catch(() => {}),
        loadShops(list, next).catch(() => {}),
        loadPsn(list, next).catch(() => {}),
      ]);

      if (run !== seq) return;
      for (const g of list) loaded.add(radarGameKey(g));
      prices.value = { ...prices.value, ...next };
    } finally {
      if (run === seq) loading.value = false;
    }
  }

  watch(
    () => (games.value || []).map(radarGameKey).join("|"),
    () => {
      load();
    },
    { immediate: true }
  );

  return { prices, loading, reload: load };
}
