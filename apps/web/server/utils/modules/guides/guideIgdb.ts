/**
 * Steam'de olmayan oyunlar için rehber (PlayStation, Nintendo, Xbox…): arama, kapak ve ekran görüntüleri IGDB'den.
 * Rehber numarası GUIDE_IGDB_BASE + IGDB numarası (packages/shared/src/guide.ts).
 */
import { guideAppIdOfIgdb, guideIgdbId } from "../../../../../../packages/shared/src/guide";
import { hasIgdbCredentials, igdbFetch, igdbImageUrl } from "../../integrations/igdb/igdb";
import { cached } from "../../infra/cache";

type Img = { image_id?: string };
type Row = { id: number; name?: string; first_release_date?: number; cover?: Img; artworks?: Img[]; screenshots?: Img[]; platforms?: { abbreviation?: string; name?: string }[] };
export type IgdbGuidePick = { appId: number; name: string; header: string; platforms: string; year: number | null };

const wide = (r: Row) => igdbImageUrl(r.artworks?.[0]?.image_id || r.screenshots?.[0]?.image_id, "screenshot_big") || igdbImageUrl(r.cover?.image_id, "cover_big") || "";
const plat = (r: Row) =>
  [...new Set((r.platforms || []).map((p) => (p.abbreviation || p.name || "").replace(/^PC \(Microsoft Windows\)$/, "PC")).filter(Boolean))].slice(0, 4).join(" · ");

/** Ada göre oyun ara (ana oyunlar; DLC ve sürümler hariç) */
export async function searchIgdbGuides(term: string, max = 8): Promise<IgdbGuidePick[]> {
  if (!hasIgdbCredentials()) return [];
  const q = term.replace(/["\\]/g, " ").trim().slice(0, 60);
  if (q.length < 2) return [];
  const rows = await igdbFetch<Row[]>(
    "games",
    `search "${q}"; fields name, first_release_date, cover.image_id, artworks.image_id, screenshots.image_id, platforms.abbreviation, platforms.name; where version_parent = null & parent_game = null; limit ${max};`,
    { timeout: 8_000 }
  ).catch(() => []);
  return rows
    .filter((r) => r.id && r.name)
    .map((r) => ({
      appId: guideAppIdOfIgdb(r.id),
      name: String(r.name),
      header: wide(r),
      platforms: plat(r),
      year: r.first_release_date ? new Date(r.first_release_date * 1000).getUTCFullYear() : null,
    }));
}

/** Rehber sayfasındaki bölüm görselleri (en fazla 12), bir hafta önbellekte */
export async function igdbGuideShots(appId: number): Promise<string[]> {
  const id = guideIgdbId(appId);
  if (!id || !hasIgdbCredentials()) return [];
  const { data } = await cached(`guides:shots:igdb:v1:${id}`, 7 * 24 * 3600, async () => {
    const [r] = await igdbFetch<Row[]>("games", `fields screenshots.image_id, artworks.image_id; where id = ${id};`, { timeout: 8_000 }).catch(() => []);
    return [...(r?.screenshots || []), ...(r?.artworks || [])].map((x) => igdbImageUrl(x.image_id, "screenshot_big")).filter((u): u is string => !!u).slice(0, 12);
  });
  return data;
}
