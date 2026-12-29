/** POST /api/admin/translate { slug, uid, approve } → isteği onaylar / reddeder, üyeye bildirim gider (yalnızca kanal sahibi) */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { notifyTranslate, translateUser } from "../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const me = await translateUser(event, 60);
  if (!isChannelOwner(me)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const { slug, uid, approve } = (await readBody(event)) || {};
  if (!/^[a-z0-9-]{1,120}$/.test(String(slug)) || !/^[\w-]{1,128}$/.test(String(uid)) || typeof approve !== "boolean") {
    throw createError({ statusCode: 400, statusMessage: "bad_request" });
  }
  const r = await apiFetch<{ changed: boolean; name: string }>(`/internal/translations/${slug}/decide`, { method: "POST", body: { uid, approve } });
  if (r.changed) await notifyTranslate(uid, approve ? "translate_ok" : "translate_no", me, r.name, slug);
  return { changed: r.changed };
});
