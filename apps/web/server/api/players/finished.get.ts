/** GET /api/players/finished?uid=… → { hours: { [kayıt kimliği]: dakika } } — "Bitirdiklerim"deki oyunlarda geçirdiği süre */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { finishedHours } from "../../utils/modules/library/playerPlatform";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`player-finished:${me}`, 40, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const uid = String(getQuery(event).uid || "");
  if (!/^[\w-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  try {
    return { hours: await finishedHours(me, uid) };
  } catch (e) {
    return toHttpError(e);
  }
});
