import { cached, cacheGet, cacheKeys, cacheSet, wantsFresh } from "../../utils/infra/cache";
import { buildDiscoverHome } from "../../utils/modules/discover/discoverHome";

/**
 * Keşfet home — Redis 3 dk (cron değişince siler); client registered_users full-scan yok.
 * Firestore hata verirse (ör. 429 kota) son sağlam kopya (24 sa) gösterilir.
 */
const TTL_SEC = 180;
const STALE_KEY = "discover:home:last-good";
const STALE_TTL_SEC = 24 * 3600;

export default defineEventHandler(async (event) => {
  const query = getQuery(event) as Record<string, unknown>;
  const fresh = wantsFresh(query);
  setHeader(event, "Cache-Control", "private, max-age=0");

  try {
    const { data, cache } = await cached(
      cacheKeys.discoverHome(),
      TTL_SEC,
      () => buildDiscoverHome(),
      { fresh }
    );
    if (cache !== "hit") await cacheSet(STALE_KEY, data, STALE_TTL_SEC).catch(() => {});
    setHeader(event, "X-Cache", cache);
    return data;
  } catch (e: any) {
    const stale = await cacheGet(STALE_KEY).catch(() => null);
    if (stale) {
      console.warn("[discover/home] stale fallback:", e?.message || e);
      setHeader(event, "X-Cache", "stale");
      return stale;
    }
    throw createError({
      statusCode: e?.statusCode || 502,
      statusMessage: e?.statusMessage || "discover_home_failed",
      data: {
        message:
          e?.data?.message ||
          e?.message ||
          "Keşfet verisi alınamadı",
      },
    });
  }
});
