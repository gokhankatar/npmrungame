import { gameStory } from "../../utils/modules/library/playerPlatform";
import { communityTtb } from "../../utils/modules/library/communityTtb";
import { requireUser } from "../../utils/modules/auth/session";
import type { FriendPlatform } from "~/utils/social/friendStatus";

const OK: FriendPlatform[] = ["steam", "psn", "xbox", "epic", "nintendo"];

/** GET /api/games/story?name=&platform= — oyun sayfasındaki hikâye ilerlemesi: bitirme süreleri (IGDB + kendi oyuncularımız) + kendi oynama süren */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const q = getQuery(event);
  const platform = String(q.platform || "") as FriendPlatform;
  if (!OK.includes(platform)) throw createError({ statusCode: 400, statusMessage: "bad_platform" });
  setHeader(event, "Cache-Control", "private, max-age=600");
  const { igdbId, ...story } = await gameStory(uid, platform, String(q.name || ""));
  return { ...story, community: await communityTtb(igdbId).catch(() => null) };
});
