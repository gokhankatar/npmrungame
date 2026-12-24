/**
 * PUT /api/play-plan — planı kaydeder.
 * body: { items: [{ key, goal: "main" | "extra" | "full", hours?: number }], weeklyHours?: number | null, breakDays?: 0-7 }
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { docCommit } from "../../utils/infra/docStore";
import { cleanPlan, planWriteOp } from "../../utils/modules/library/playPlanServer";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`play-plan-save:${uid}`, 40, 60_000);
  const plan = cleanPlan(await readBody(event));
  await docCommit([planWriteOp(uid, plan)]);
  return { ok: true, plan };
});
