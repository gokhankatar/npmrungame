/** GET /api/referral/admin?page=&pending= — yalnızca site sahibi: sıralama (uid'li), elenenler, onay bekleyenler (20'şer) */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser } from "../../utils/modules/auth/session";
import { ownerGiftBoard } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!SERVER_OWNER_UID || uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "no-store");
  const q = getQuery(event);
  return ownerGiftBoard(Number(q.page) || 1, Number(q.pending) || 1);
});
