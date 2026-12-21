/**
 * Oyun adından IGDB'nin dikey kapağı. Ad → IGDB eşleşmesi kalıcı (igdb_name_map);
 * kapak oyun başına 30 gün saklanır, bulunamayan 7 gün. IGDB yanıt vermezse saklanmaz.
 */
import { cacheGet, cacheSet } from "../../infra/cache";
import { igdbImageUrl } from "../../integrations/igdb/igdb";
import { igdbQueued, nameToIgdb, normName } from "./timeToBeat";

const coverKey = (id: number) => `game:cover:v1:${id}`;

/** Ad (verildiği gibi) → kapak adresi; bulunamayan null */
export async function portraitCovers(names: string[]): Promise<Map<string, string | null>> {
  const clean = [...new Set(names.map((n) => String(n || "").replace(/[™®©]/g, "").trim().slice(0, 200)).filter(Boolean))];
  const out = new Map<string, string | null>();
  if (!clean.length) return out;
  const ids = await nameToIgdb(clean).catch(() => new Map<string, number>());
  const byId = new Map<number, string | null>();
  const need: number[] = [];
  await Promise.all(
    [...new Set(ids.values())].map(async (id) => {
      const hit = await cacheGet<{ url: string | null }>(coverKey(id)).catch(() => null);
      if (hit) byId.set(id, hit.url);
      else need.push(id);
    })
  );
  for (let i = 0; i < need.length; i += 100) {
    const part = need.slice(i, i + 100);
    const rows = await igdbQueued<{ id: number; cover?: { image_id?: string } }[]>(
      "games",
      `fields cover.image_id; where id = (${part.join(",")}); limit ${part.length};`
    ).catch(() => null);
    if (!rows) continue;
    const got = new Map(rows.map((r) => [r.id, igdbImageUrl(r.cover?.image_id, "cover_big_2x") || null]));
    await Promise.all(
      part.map((id) => {
        const url = got.get(id) ?? null;
        byId.set(id, url);
        return cacheSet(coverKey(id), { url }, url ? 30 * 86400 : 7 * 86400).catch(() => {});
      })
    );
  }
  for (const n of names) {
    const c = String(n || "").replace(/[™®©]/g, "").trim().slice(0, 200);
    const id = ids.get(normName(c));
    out.set(n, id ? (byId.get(id) ?? null) : null);
  }
  return out;
}
