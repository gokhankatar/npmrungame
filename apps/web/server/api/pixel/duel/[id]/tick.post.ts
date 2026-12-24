/** POST /api/pixel/duel/:id/tick — sıradakinin süresi dolduysa otomatik pas (süreyi sunucu denetler) */
import { requireUser } from "../../../../utils/modules/auth/session";
import { rateLimit } from "../../../../utils/modules/connector/companionHttp";
import { duelTick } from "../../../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-tick:${uid}`, 30, 60_000);
  const id = String(getRouterParam(event, "id") || "");
  if (!/^[\w-]{6,16}$/.test(id)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  return duelTick(uid, id);
});
