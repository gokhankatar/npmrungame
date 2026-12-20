import { cached, wantsFresh } from "../../utils/infra/cache";

/**
 * Ücretsiz kur: Frankfurter (ECB) — API key yok.
 * usdTry = 1 USD kaç TRY, eurTry = 1 EUR kaç TRY
 */
const TTL_SEC = 3600; // 1 saat

export default defineEventHandler(async (event) => {
  const fresh = wantsFresh(getQuery(event) as Record<string, unknown>);

  try {
    const { data, cache } = await cached(
      "fx:rates:v1",
      TTL_SEC,
      async () => {
        const fx = await $fetch<{ rates?: { TRY?: number; EUR?: number } }>(
          "https://api.frankfurter.app/latest",
          {
            params: { from: "USD", to: "TRY,EUR" },
            timeout: 8_000,
          }
        );
        const usdTry = Number(fx?.rates?.TRY);
        const eurPerUsd = Number(fx?.rates?.EUR);
        if (!Number.isFinite(usdTry) || usdTry <= 0) {
          return {
            success: false as const,
            message: "Kur alınamadı",
            data: null,
          };
        }
        const eurTry =
          Number.isFinite(eurPerUsd) && eurPerUsd > 0
            ? usdTry / eurPerUsd
            : null;
        return {
          success: true as const,
          data: { usdTry, eurTry, source: "frankfurter.app" },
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
