/** POST /api/referral/admin { action: "remove" | "restore", uid } — yalnızca site sahibi: katılımcıyı eler ya da geri alır */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser } from "../../utils/modules/auth/session";
import { moderateEntrant } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!SERVER_OWNER_UID || uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const body = (await readBody(event).catch(() => null)) || {};
  const action = body.action === "remove" || body.action === "restore" ? body.action : null;
  const target = typeof body.uid === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(body.uid) ? body.uid : "";
  if (!action || !target || target === SERVER_OWNER_UID) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  return moderateEntrant(action, target);
});
