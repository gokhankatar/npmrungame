import { igdbCardGames, nameToIgdb } from "../../modules/library/timeToBeat";
import { normName } from "~/utils/games/completion";

/**
 * Microsoft, PC'de mağaza dışı oynanan oyunlara ("Win32": Steam vb.) görsel vermez.
 * Görseli olmayanları adla IGDB'den tamamlar. Eşleşmeler önbellekte tutulur; her çağrıda
 * IGDB'ye en fazla 10 yeni ad sorulur, kalanlar sonraki yenilemelerde dolar.
 */
export async function fillMissingXboxImages<T extends { name: string; displayImage: string | null }>(rows: T[]): Promise<T[]> {
  const missing = rows.filter((r) => !r.displayImage && r.name);
  if (!missing.length) return rows;
  try {
    const ids = await nameToIgdb(missing.map((r) => r.name.replace(/[™®©]/g, "").trim()));
    if (!ids.size) return rows;
    const cards = await igdbCardGames([...new Set(ids.values())]);
    for (const r of missing) {
      const id = ids.get(normName(r.name.replace(/[™®©]/g, "").trim()));
      const card = id ? cards.get(id) : null;
      const img = card?.cover_image || card?.background_image;
      if (img) r.displayImage = String(img);
    }
  } catch {
    // IGDB yoksa görselsiz kalır
  }
  return rows;
}
