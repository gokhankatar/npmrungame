/** GET /api/referral/admin?page= — yalnızca site sahibi: sıralama (uid'li) ve elenenler */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser } from "../../utils/modules/auth/session";
import { ownerGiftBoard } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!SERVER_OWNER_UID || uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "no-store");
  return ownerGiftBoard(Number(getQuery(event).page) || 1);
});
