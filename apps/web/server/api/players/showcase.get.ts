/** GET /api/players/showcase?uid=… → { games: PlayerShowcaseGame[] } — profil bannerı: en çok oynadığı oyunlar */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { showcase } from "../../utils/modules/library/playerPlatform";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  rateLimit(`player-showcase:${me}`, 40, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const uid = String(getQuery(event).uid || "");
  if (!/^[\w-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  try {
    return { games: await showcase(me, uid) };
  } catch (e) {
    return toHttpError(e);
  }
});
