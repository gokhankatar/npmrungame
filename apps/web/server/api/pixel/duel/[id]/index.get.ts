/** GET /api/pixel/duel/:id — düello özeti */
import { requireUser } from "../../../../utils/modules/auth/session";
import { getDuel } from "../../../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const id = String(getRouterParam(event, "id") || "");
  if (!/^[\w-]{6,16}$/.test(id)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  return getDuel(uid, id);
});
