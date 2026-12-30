/** GET /api/admin/api-errors → dış servis hatalarının ayrıntısı, son 7 gün (yalnızca site sahibi) */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { apiErrorGroups } from "../../utils/infra/apiErrors";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`admin:api-errors:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  return { errors: await apiErrorGroups(7) };
});
