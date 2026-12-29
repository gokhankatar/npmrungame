/** POST /api/translate/:slug/request → "çeviriden faydalanmak istiyorum"; kanal sahibine bildirim gider */
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { SERVER_OWNER_UID } from "../../../utils/integrations/ga4/ga4";
import { notifyTranslate, slugOf, translateUser, visibleGame } from "../../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const uid = await translateUser(event, 10);
  const slug = slugOf(event);
  const game = await visibleGame(uid, slug);
  if (game.opened) return { request: "approved" };
  const { created } = await apiFetch<{ created: boolean }>(`/internal/translations/${slug}/request`, { method: "POST", body: { uid } });
  if (created) await notifyTranslate(SERVER_OWNER_UID, "translate_request", uid, game.name, slug);
  return { request: created ? "pending" : game.request };
});
