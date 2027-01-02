import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { cached } from "../../utils/infra/cache";
import { igdbFetch, igdbImageUrl, unixToIsoDate } from "../../utils/integrations/igdb/igdb";
import { wideArtwork, type ArtGame } from "../../utils/modules/library/playerPlatform";

export type GameMedia = {
  /** Üst alanın geniş görseli */
  art: string | null;
  trailer: { id: string; name: string } | null;
  shots: string[];
  released: string | null;
  genres: { name: string }[];
};
type Row = ArtGame & { videos?: { name?: string; video_id?: string }[]; screenshots?: { image_id?: string }[]; first_release_date?: number; genres?: { name?: string }[] };

const MAX_SHOTS = 8;
const ART = ["artworks", "parent_game.artworks", "version_parent.artworks"].flatMap((x) => ["image_id", "width", "height", "artwork_type", "alpha_channel"].map((f) => `${x}.${f}`)).join(",");

/** GET /api/games/media?id=IGDB → geniş görsel, fragman (YouTube kimliği), ekran görüntüleri (1080p), çıkış tarihi, türler */
export default defineEventHandler(async (event): Promise<GameMedia> => {
  const id = Number(getQuery(event).id);
  if (!Number.isSafeInteger(id) || id <= 0) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  rateLimit(`games:media:${getRequestIP(event, { xForwardedFor: true }) || "?"}`, 60, 60_000);
  const { data } = await cached(`igdb:media:v2:${id}`, 7 * 24 * 3600, async (): Promise<GameMedia> => {
    const [g] = await igdbFetch<Row[]>(
      "games",
      `fields first_release_date,genres.name,videos.name,videos.video_id,screenshots.image_id,${ART}; where id = ${id}; limit 1;`
    );
    const videos = (g?.videos || []).filter((v) => /^[\w-]{11}$/.test(v.video_id || ""));
    const named = (re: RegExp) => videos.find((v) => re.test(v.name || ""));
    const v = named(/(launch|release|official).*trailer/i) || named(/trailer/i) || named(/gameplay/i) || videos[0];
    const urls = (list: { image_id?: string }[] | undefined) => (list || []).map((x) => igdbImageUrl(x.image_id, "1080p")).filter((x): x is string => !!x);
    const shots = urls(g?.screenshots);
    const art = igdbImageUrl(g && wideArtwork(g), "1080p") || shots[0] || null;
    if (shots.length < 4) shots.push(...urls(g?.artworks));
    return {
      art,
      trailer: v ? { id: v.video_id!, name: v.name || "" } : null,
      shots: shots.slice(0, MAX_SHOTS),
      released: unixToIsoDate(g?.first_release_date),
      genres: (g?.genres || []).flatMap((x) => (x.name ? [{ name: x.name }] : [])),
    };
  });
  setHeader(event, "Cache-Control", "public, max-age=3600");
  return data;
});
