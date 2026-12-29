/** GET /api/translate/:slug/pack → çeviri paketi (yalnızca açan üyeye); masaüstü uygulaması saklar */
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { slugOf, translateUser, visibleGame } from "../../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const uid = await translateUser(event, 10);
  const slug = slugOf(event);
  await visibleGame(uid, slug);
  return apiFetch(`/internal/translations/${slug}/pack/${encodeURIComponent(uid)}`, { timeout: 20_000 });
});
