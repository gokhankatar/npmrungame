import { guideBySlug, guideTeaser } from "../../utils/modules/guides/guideApi";

/** GET /api/guides/:slug — yayındaki rehberin herkese açık hali (başlıklar); içerik /api/guides/full/:slug */
export default defineEventHandler(async (event) => {
  const slug = String(getRouterParam(event, "slug") || "");
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) throw createError({ statusCode: 404, statusMessage: "no_guide" });
  setHeader(event, "Cache-Control", "public, max-age=60, s-maxage=300");
  return guideTeaser(await guideBySlug(slug));
});
