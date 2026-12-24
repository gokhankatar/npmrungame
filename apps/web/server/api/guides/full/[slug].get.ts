import { SERVER_OWNER_UID } from "../../../utils/integrations/ga4/ga4";
import { docGet } from "../../../utils/infra/docStore";
import { requireUser } from "../../../utils/modules/auth/session";
import { cacheSetNx } from "../../../utils/infra/cache";
import { logAnalysis } from "../../../utils/modules/analysis/analysisLog";
import { guideBySlug, guideReaderXp } from "../../../utils/modules/guides/guideApi";

/** GET /api/guides/full/:slug — rehberin tamamı: yalnızca üyeler, rozet seviyesi GUIDE_MIN_LEVEL ve üstü */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const slug = String(getRouterParam(event, "slug") || "");
  if (!/^[a-z0-9-]{1,120}$/.test(slug)) throw createError({ statusCode: 404, statusMessage: "no_guide" });
  if (uid !== SERVER_OWNER_UID) {
    const xp = Number((await docGet(`registered_users/${uid}`))?.badgeXp) || 0;
    if (xp < guideReaderXp()) throw createError({ statusCode: 403, statusMessage: "level_low" });
  }
  const guide = await guideBySlug(slug);
  // Analiz kayıtları: kim hangi rehberi açtı (site sahibi hariç; aynı kişi aynı rehber günde bir kez)
  if (uid !== SERVER_OWNER_UID && (await cacheSetNx(`guides:read:${uid}:${slug}`, 20 * 3600).catch(() => false))) {
    void logAnalysis({ uid, type: "guide", title: guide.name, detail: [`${guide.body.length} bölüm`] });
  }
  return guide;
});
