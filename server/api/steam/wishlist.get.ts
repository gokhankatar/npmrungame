import {
  fetchSteamStorePrices,
  requireSteamId,
  steamGet,
  steamHeaderUrl,
} from "../../utils/steamApi";

type WishlistRow = {
  appId: number;
  name: string;
  priority: number;
  added: number;
  headerUrl: string;
  reviewScore: number | null;
  discountPct: number;
};

type WishlistApiItem = {
  appid?: number;
  priority?: number;
  date_added?: number;
};

/**
 * Eski store wishlistdata endpoint artık HTML (login/age wall) dönüyor.
 * Resmi yol: IWishlistService/GetWishlist + isimler için store browse.
 */
export default defineEventHandler(async (event) => {
  const steamId = requireSteamId(getQuery(event).steamId);

  try {
    const res = await steamGet<{
      response?: { items?: WishlistApiItem[] };
    }>("/IWishlistService/GetWishlist/v1/", { steamid: steamId });

    const rawItems = res?.response?.items || [];
    if (!rawItems.length) {
      return {
        success: false,
        data: { count: 0, items: [] },
        message:
          "İstek listesi boş veya alınamadı. Steam’de Oyun detayları = Herkese Açık olsun, sonra yenile.",
      };
    }

    const sorted = [...rawItems]
      .map((it) => ({
        appId: Number(it.appid || 0),
        priority: Number(it.priority ?? 0),
        added: Number(it.date_added ?? 0),
      }))
      .filter((it) => it.appId > 0)
      .sort((a, b) => a.priority - b.priority || b.added - a.added);

    // İsim / kapak — store browse (API key); çok uzun listelerde ilk 200
    const enrichIds = sorted.slice(0, 200).map((i) => i.appId);
    const prices = await fetchSteamStorePrices(enrichIds, {
      cc: "TR",
      lang: "turkish",
    }).catch(() => []);
    const byId = new Map(prices.map((p) => [p.appId, p]));

    const items: WishlistRow[] = sorted.map((it) => {
      const meta = byId.get(it.appId);
      return {
        appId: it.appId,
        name: meta?.name || `App ${it.appId}`,
        priority: it.priority,
        added: it.added,
        headerUrl: meta?.headerUrl || steamHeaderUrl(it.appId),
        reviewScore: null,
        discountPct: meta?.discountPct || 0,
      };
    });

    return {
      success: true,
      data: { count: items.length, items },
    };
  } catch (error: any) {
    const status = Number(error?.statusCode || 0);
    if (status === 401 || status === 403) {
      throw error;
    }
    return {
      success: false,
      data: { count: 0, items: [] },
      message:
        error?.data?.message ||
        error?.message ||
        "İstek listesi alınamadı. Steam gizlilik (Oyun detayları) Public olmalı.",
    };
  }
});
