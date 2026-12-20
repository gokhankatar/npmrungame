import { createHash } from "node:crypto";
import {
  cached,
  cacheDel,
  cacheKeys,
  wantsFresh,
} from "../../utils/infra/cache";
import { fetchSteamStorePrices } from "../../utils/integrations/steam/steamApi";

/**
 * Steam store fiyat / indirim.
 * Query: appIds=1,2,3  cc=TR  (max 48)
 * Redis: aynı appId set’i 1 saat cache — boş/başarısız cevap cache’lenmez.
 */
export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const raw = String(q.appIds || "").trim();
  const ids = [
    ...new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^\d+$/.test(s))
        .map(Number)
        .filter((n) => n > 0)
    ),
  ]
    .sort((a, b) => a - b)
    .slice(0, 48);
  const cc = String(q.cc || "TR").trim().toUpperCase().slice(0, 2) || "TR";
  const fresh = wantsFresh(q as Record<string, unknown>);

  if (!ids.length) {
    return {
      success: true,
      data: { items: [], currency: cc, priced: 0, onSale: 0 },
    };
  }

  const fingerprint = createHash("sha1")
    .update(ids.join(","))
    .digest("hex")
    .slice(0, 16);
  const key = cacheKeys.steamStorePrices(cc, fingerprint);

  const { data, cache } = await cached(
    key,
    3600,
    async () => {
      const items = await fetchSteamStorePrices(ids, { cc, concurrency: 5 });
      const currency = items.find((i) => i.currency)?.currency || cc;
      return {
        success: true as const,
        data: {
          currency,
          items,
          priced: items.filter((i) => i.final != null).length,
          onSale: items.filter((i) => i.discountPct > 0).length,
        },
      };
    },
    { fresh }
  );

  // Rate-limit / boş cevap → bir sonraki denemede tekrar Steam’e git
  if (!(data?.data?.priced > 0)) {
    await cacheDel(key);
  }

  setHeader(event, "X-Cache", cache);
  return data;
});
