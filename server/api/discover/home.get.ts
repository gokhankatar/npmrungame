import { cached, cacheKeys, wantsFresh } from "../../utils/cache";
import { buildDiscoverHome } from "../../utils/discoverHome";

/** Keşfet home — Redis 75 sn; client registered_users full-scan yok */
const TTL_SEC = 75;

export default defineEventHandler(async (event) => {
  const query = getQuery(event) as Record<string, unknown>;
  const fresh = wantsFresh(query);

  try {
    const { data, cache } = await cached(
      cacheKeys.discoverHome(),
      TTL_SEC,
      () => buildDiscoverHome(),
      { fresh }
    );
    setHeader(event, "X-Cache", cache);
    setHeader(event, "Cache-Control", "private, max-age=0");
    return data;
  } catch (e: any) {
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
