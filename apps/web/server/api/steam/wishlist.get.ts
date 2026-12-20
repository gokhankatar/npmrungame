import { cached, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import {
  fetchSteamStoreHeader,
  fetchSteamStorePrices,
  requireSteamId,
  steamCoverCandidates,
  steamGet,
  steamHeaderUrl,
} from "../../utils/integrations/steam/steamApi";

type WishlistRow = {
  appId: number;
  name: string;
  priority: number;
  added: number;
  headerUrl: string;
  coverUrls: string[];
  reviewScore: number | null;
  discountPct: number;
};

type WishlistApiItem = {
  appid?: number;
  priority?: number;
  date_added?: number;
};

const TTL_SEC = 600; // 10 dk

/**
 * Eski store wishlistdata endpoint artık HTML (login/age wall) dönüyor.
 * Resmi yol: IWishlistService/GetWishlist + isimler için store browse.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const steamId = requireSteamId(query.steamId);
  const fresh = wantsFresh(query as Record<string, unknown>);

  try {
    const { data, cache } = await cached(
      cacheKeys.steamWishlist(steamId),
      TTL_SEC,
      async () => {
        const res = await steamGet<{
          response?: { items?: WishlistApiItem[] };
        }>("/IWishlistService/GetWishlist/v1/", { steamid: steamId });

        const rawItems = res?.response?.items || [];
        if (!rawItems.length) {
          return {
            success: false as const,
            data: { count: 0, items: [] as WishlistRow[] },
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

        const enrichIds = sorted.slice(0, 200).map((i) => i.appId);
        const prices = await fetchSteamStorePrices(enrichIds, {
          cc: "TR",
          lang: "turkish",
        }).catch(() => []);
        const byId = new Map(prices.map((p) => [p.appId, p]));

        const needHeader = sorted
          .filter((it) => {
            const h = byId.get(it.appId)?.headerUrl;
            return !h;
          })
          .slice(0, 24);

        const headerById = new Map<number, string>();
        for (let i = 0; i < needHeader.length; i += 4) {
          const batch = needHeader.slice(i, i + 4);
          const rows = await Promise.all(
            batch.map(async (it) => {
              const url = await fetchSteamStoreHeader(it.appId);
              return url ? ([it.appId, url] as const) : null;
            })
          );
          for (const row of rows) {
            if (row) headerById.set(row[0], row[1]);
          }
        }

        const items: WishlistRow[] = sorted.map((it) => {
          const meta = byId.get(it.appId);
          const storeHeader =
            meta?.headerUrl || headerById.get(it.appId) || null;
          const coverUrls = steamCoverCandidates(it.appId, {
            storeHeaderUrl: storeHeader,
          });
          return {
            appId: it.appId,
            name: meta?.name || `App ${it.appId}`,
            priority: it.priority,
            added: it.added,
            headerUrl: storeHeader || coverUrls[0] || steamHeaderUrl(it.appId),
            coverUrls,
            reviewScore: null,
            discountPct: meta?.discountPct || 0,
          };
        });

        return {
          success: true as const,
          data: { count: items.length, items },
        };
      },
      { fresh }
    );

    setHeader(event, "X-Cache", cache);
    return data;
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
