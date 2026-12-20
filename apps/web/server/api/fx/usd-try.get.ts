import { cached, cacheKeys, wantsFresh } from "../../utils/infra/cache";

/**
 * Ücretsiz kur: Frankfurter (ECB) — API key yok.
 * 1 USD = ? TRY
 */
const TTL_SEC = 3600; // 1 saat

export default defineEventHandler(async (event) => {
  const fresh = wantsFresh(getQuery(event) as Record<string, unknown>);

  try {
    const { data, cache } = await cached(
      cacheKeys.fxUsdTry(),
      TTL_SEC,
      async () => {
        const fx = await $fetch<{
          amount?: number;
          base?: string;
          rates?: { TRY?: number };
        }>("https://api.frankfurter.app/latest", {
          params: { from: "USD", to: "TRY" },
          timeout: 8_000,
        });
        const tryPerUsd = Number(fx?.rates?.TRY);
        if (!Number.isFinite(tryPerUsd) || tryPerUsd <= 0) {
          return {
            success: false as const,
            message: "Kur alınamadı",
            data: null,
          };
        }
        return {
          success: true as const,
          data: {
            from: "USD",
            to: "TRY",
            rate: tryPerUsd,
            source: "frankfurter.app",
          },
        };
      },
      { fresh }
    );

    setHeader(event, "X-Cache", cache);
    return data;
  } catch (e: any) {
    return {
      success: false,
      message: e?.message || "Kur servisi yanıt vermedi",
      data: null,
    };
  }
});
