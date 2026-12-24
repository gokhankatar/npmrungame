/**
 * Radar oyunları için PC mağaza fiyatları (Epic, GOG, Microsoft Store…). Hesap: server/utils/integrations/itad/itadPrices.ts
 * Body: { titles: string[], country?: "TR" }. Anahtar yoksa boş döner (enabled:false): panel yalnızca Steam gösterir.
 */
import { itadPrices, type RadarShopPrice } from "../../utils/integrations/itad/itadPrices";

export type { RadarShopPrice };
const MAX_TITLES = 24;

export default defineEventHandler(async (event) => {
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

  const r = await itadPrices(titles, country);
  const items: Record<string, RadarShopPrice[]> = {};
  for (const [t, list] of r.items) items[t] = list;
  setHeader(event, "X-Cache", r.cache);
  return { success: true, data: { enabled: r.enabled, items } };
});
