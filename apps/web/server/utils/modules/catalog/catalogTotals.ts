/**
 * Katalog sayıları — TEK kaynak. Hem Servisler kartı (services.get.ts "{n} kayıt bizde")
 * hem de katalog detay sayfası (catalog.get.ts özet toplamları) aynı tanımı kullanmalı,
 * yoksa kart ve detay farklı sayı gösterir (tutarsızlık). Buradaki süzgeçler catalog.get.ts
 * ile BİREBİR aynı olmalı: ttb = gerçek süresi olan + süresiz olmayan; ours = topluluk süreleri;
 * media = TMDB katalog. 2 dakika bellekte tutulur (sahip sayfayı sık açsa da ucuz kalsın).
 */
import { docList } from "../../infra/docStore";
import { communityTtbAll } from "../library/communityTtb";
import { isEndless } from "../library/endlessConfig";
import { loadCatalog } from "../watch/mediaCatalog";

export type CatalogTotals = {
  ttb: number;
  name: number;
  steam: number;
  ours: number;
  media: number;
  total: number;
};

const MEM_MS = 120_000;
let cache: { at: number; val: CatalogTotals } | null = null;

const hasTtb = (d: Record<string, any>) =>
  Number(d?.ttb?.main) > 0 || Number(d?.ttb?.extra) > 0 || Number(d?.ttb?.full) > 0;

/** 5 türün gerçek (detay sayfasıyla aynı) kayıt sayıları + toplamı. */
export async function catalogTotals(): Promise<CatalogTotals> {
  if (cache && Date.now() - cache.at < MEM_MS) return cache.val;

  const [ttbAll, nameRows, steamRows, community, media] = await Promise.all([
    docList("igdb_ttb", ["name", "ttb"]),
    docList("igdb_name_map", ["igdbId"]),
    docList("igdb_steam_map", ["igdbId"]),
    communityTtbAll().catch(() => ({ games: {} as Record<string, unknown> })),
    loadCatalog().catch(() => new Map()),
  ]);

  // ttb: süresi olan VE süresiz (endless) olmayan — catalog.get.ts ile aynı süzgeç
  const ttb = ttbAll.filter((r) => hasTtb(r.data) && !isEndless(String(r.data.name || ""))).length;
  const name = nameRows.length;
  const steam = steamRows.length;
  const ours = Object.keys(community.games || {}).length;
  const mediaN = media.size;
  const total = ttb + name + steam + ours + mediaN;

  const val: CatalogTotals = { ttb, name, steam, ours, media: mediaN, total };
  cache = { at: Date.now(), val };
  return val;
}
