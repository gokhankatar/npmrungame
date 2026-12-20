/**
 * GET /api/players/platform?uid=…            → { platforms } bağlı Epic / Nintendo'nun adı (misafire de açık)
 * GET /api/players/platform?uid=…&platform=… → PlayerPlatform özeti (giriş ister; Epic / Nintendo yalnızca arkadaşa)
 */
import { FRIEND_PLATFORMS, type FriendPlatform } from "~/utils/social/friendStatus";
import { accountOf, deviceOf } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { linkedPrivatePlatforms, playerPlatform } from "../../utils/modules/library/playerPlatform";

export default defineEventHandler(async (event) => {
  const me = (await accountOf(event))?.uid ?? null;
  rateLimit(`player-platform:${me ?? deviceOf(event).ip}`, 120, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const q = getQuery(event);
  const uid = String(q.uid || "");
  const platform = String(q.platform || "");
  if (!/^[\w-]{1,128}$/.test(uid) || (platform && !Object.hasOwn(FRIEND_PLATFORMS, platform))) {
    throw createError({ statusCode: 400, statusMessage: "bad_request" });
  }
  try {
    if (!platform) return { platforms: await linkedPrivatePlatforms(me, uid) };
    if (!me) throw createError({ statusCode: 401, statusMessage: "unauthorized" });
    return await playerPlatform(me, uid, platform as FriendPlatform);
  } catch (e) {
    return toHttpError(e);
  }
});
