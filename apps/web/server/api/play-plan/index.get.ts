/**
 * GET /api/play-plan — oyuncunun oynama planı, aday oyunlar, tempo profili ve bitirme hızı.
 * Takvim sayfada kurulur (app/utils/games/playPlan.ts).
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { loadPlan } from "../../utils/modules/library/playPlanServer";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`play-plan:${uid}`, 30, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  return await loadPlan(uid);
});
