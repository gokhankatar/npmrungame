/** POST /api/pixel/duel/:id — düelloyu açar (sıra sendeyse ve süren kimse yokken dolduysa süre baştan başlar) */
import { requireUser } from "../../../../utils/modules/auth/session";
import { openDuel } from "../../../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const id = String(getRouterParam(event, "id") || "");
  if (!/^[\w-]{6,16}$/.test(id)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  return openDuel(uid, id);
});
