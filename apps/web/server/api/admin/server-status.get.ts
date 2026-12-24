/**
 * GET /api/admin/server-status — sunucunun son durumu (yalnızca site sahibi).
 * Veriyi sunucudaki docker/server-status.sh 5 dakikada bir Redis'e yazar; yoksa { missing: true }.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { cacheGet } from "../../utils/infra/cache";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`admin:server:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const status = await cacheGet<Record<string, unknown>>("server:status:v1");
  return status ? { status } : { missing: true };
});
