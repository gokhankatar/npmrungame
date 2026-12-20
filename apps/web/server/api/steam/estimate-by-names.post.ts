import { createHash } from "node:crypto";
import { cached, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import { estimateSteamPricesByNames } from "../../utils/integrations/steam/steamApi";

/**
 * Oyun adlarından Steam mağaza fiyat tahmini (PSN kütüphane değeri vb.).
 * Body: { names: string[], cc?: "TR", fresh?: boolean }
 */
export default defineEventHandler(async (event) => {
  const body = await readBody<{
    names?: string[];
    cc?: string;
    fresh?: boolean | string | number;
  }>(event);

  const names = Array.isArray(body?.names)
    ? body!.names.map((n) => String(n || "").trim()).filter(Boolean)
    : [];
  const cc = String(body?.cc || "TR").trim().toUpperCase().slice(0, 2) || "TR";
  const fresh = wantsFresh(body as Record<string, unknown>);

  if (!names.length) {
    return {
      success: true,
      data: {
        currency: cc,
        items: [],
        priced: 0,
        scanned: 0,
        totalFinal: 0,
        totalInitial: 0,
      },
    };
  }

  const fingerprint = createHash("sha1")
    .update(
      [...new Set(names.map((n) => n.toLowerCase()))]
        .sort()
        .slice(0, 24)
        .join("|")
    )
    .digest("hex")
    .slice(0, 16);

  const { data, cache } = await cached(
    cacheKeys.steamEstimateByNames(cc, fingerprint),
    6 * 3600,
    async () => {
      const est = await estimateSteamPricesByNames(names, {
        cc,
        concurrency: 3,
      });
      return { success: true as const, data: est };
    },
    { fresh }
  );

  setHeader(event, "X-Cache", cache);
  return data;
});
