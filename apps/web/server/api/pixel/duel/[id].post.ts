/** POST /api/pixel/duel/:id — sıradaki turu açar */
import { requireUser } from "../../../utils/modules/auth/session";
import { playDuel } from "../../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const id = String(getRouterParam(event, "id") || "");
  if (!/^[\w-]{6,16}$/.test(id)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  return playDuel(uid, id);
});
