/**
 * GET /api/players/hours?uid=… → { hours: { [oyun anahtarı]: dakika } }
 * Oyuncunun "oynama listesi"ndeki oyunlarda geçirdiği süre.
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { listHours } from "../../utils/modules/friends/friends";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`player-hours:${me}`, 40, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const uid = String(getQuery(event).uid || "");
  if (!/^[\w-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  try {
    return { hours: await listHours(me, uid) };
  } catch (e) {
    return toHttpError(e);
  }
});
