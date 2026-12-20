/** GET /api/friends/status → { friends: { [uid]: FriendStatus } } — arkadaşların anlık durumu (45 sn önbellek) */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { friendStatuses } from "../../utils/modules/friends/friends";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`friends:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  try {
    return { friends: await friendStatuses(uid) };
  } catch (e) {
    return toHttpError(e);
  }
});
