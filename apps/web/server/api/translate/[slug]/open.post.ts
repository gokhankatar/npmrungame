/** POST /api/translate/:slug/open → oyunun Türkçesini açar (bir kez). Seviyesi ve jetonu yetmeyene 403 level_low */
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { slugOf, translateAccess, translateUser, visibleGame } from "../../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const uid = await translateUser(event);
  const slug = slugOf(event);
  const game = await visibleGame(uid, slug);
  if (game.opened) return { opened: true };
  if (!(await translateAccess(uid)).allowed) throw createError({ statusCode: 403, statusMessage: "level_low" });
  return apiFetch<{ opened: true }>(`/internal/translations/${slug}/open`, { method: "POST", body: { uid } });
});
