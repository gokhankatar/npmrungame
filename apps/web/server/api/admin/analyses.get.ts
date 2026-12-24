/**
 * GET /api/admin/analyses?before=&type=watch|play|scene|guide → { items, next } — üyelerin yaptığı analizler (yalnızca site sahibi).
 * Sayfa başına 20 kayıt; next, bir sonraki sayfa için before değeridir.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { listAnalyses, type AnalysisType } from "../../utils/modules/analysis/analysisLog";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`admin:analyses:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const q = getQuery(event);
  const before = Number(q.before) || undefined;
  const type = q.type === "watch" || q.type === "play" || q.type === "scene" || q.type === "guide" ? (q.type as AnalysisType) : undefined;
  return listAnalyses({ before, type, limit: 20 });
});
