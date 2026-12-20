/** GET /api/players/status?uid=… → { status: FriendStatus | null } — profildeki anlık durum (45 sn önbellek) */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { playerStatus } from "../../utils/modules/friends/friends";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`player-status:${me}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const uid = String(getQuery(event).uid || "");
  if (!/^[\w-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  try {
    return { status: await playerStatus(me, uid) };
  } catch (e) {
    return toHttpError(e);
  }
});
