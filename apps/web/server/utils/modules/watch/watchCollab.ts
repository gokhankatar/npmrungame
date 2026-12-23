/**
 * "Bunu sevenler şunu da sevdi": bütün üyelerin Ne izlesem işaretlerinden ve sevdiği yapımlardan öğrenilen birliktelik.
 * Her üyenin olumlu listesi (beğendi, listesine ekledi, izledi, "bayıldığım yapımlar") birlikte sayılır;
 * en az iki farklı üyenin birlikte sevdiği çiftler sinyal olur. Üye arttıkça kendiliğinden güçlenir, dışarıya istek yok.
 * Hesap 30 dk'da bir yenilenir (bellekte, birkaç bin üyede milisaniyeler).
 */
import { docList } from "../../infra/docStore";
import { buildIndex, positives, type CollabIndex } from "./watchCollabCore";

const TTL_MS = 30 * 60_000;
let mem: CollabIndex | null = null;
let building: Promise<CollabIndex> | null = null;

export async function collabIndex(): Promise<CollabIndex> {
  if (mem && Date.now() - mem.at < TTL_MS) return mem;
  building ??= (async () => {
    try {
      const rows = await docList("watch_fit", ["marks", "taste"]);
      mem = buildIndex(rows.map((r) => positives((r.data as any)?.marks, (r.data as any)?.taste?.seeds)));
      return mem;
    } catch {
      return mem || { n: new Map(), co: new Map(), users: 0, at: Date.now() };
    } finally {
      building = null;
    }
  })();
  return building;
}

