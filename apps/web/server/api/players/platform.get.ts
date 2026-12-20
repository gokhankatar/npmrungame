/**
 * GET /api/players/platform?uid=…            → { platforms } ziyaretçiye ayrıca açık olan platformlar (Epic, Nintendo)
 * GET /api/players/platform?uid=…&platform=… → PlayerPlatform özeti
 */
import { FRIEND_PLATFORMS, type FriendPlatform } from "~/utils/social/friendStatus";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { playerPlatform, privatePlatforms } from "../../utils/modules/library/playerPlatform";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`player-platform:${me}`, 120, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const q = getQuery(event);
  const uid = String(q.uid || "");
  const platform = String(q.platform || "");
  if (!/^[\w-]{1,128}$/.test(uid) || (platform && !Object.hasOwn(FRIEND_PLATFORMS, platform))) {
    throw createError({ statusCode: 400, statusMessage: "bad_request" });
  }
  try {
    return platform ? await playerPlatform(me, uid, platform as FriendPlatform) : { platforms: await privatePlatforms(me, uid) };
  } catch (e) {
    return toHttpError(e);
  }
});
