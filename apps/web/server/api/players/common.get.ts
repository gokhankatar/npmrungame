/** GET /api/players/common?uid=… — bakan üye ile oyuncunun ortak oyunları, türü ve arkadaş sayısı */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { commonGround } from "../../utils/modules/discover/playerDiscover";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`player-common:${me}`, 40, 60_000);
  const uid = String(getQuery(event).uid || "");
  if (!/^[\w-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  try {
    return await commonGround(me, uid);
  } catch (e) {
    return toHttpError(e);
  }
});
