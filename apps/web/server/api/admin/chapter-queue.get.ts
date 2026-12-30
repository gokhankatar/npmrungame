/** GET /api/admin/chapter-queue — YouTube bölüm otomasyonunda bekleyen işler (yalnızca site sahibi; YouTube kotası harcamaz) */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { queueOverview } from "../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`admin:chapter-queue:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  return queueOverview(100);
});
