import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser } from "../../utils/modules/auth/session";
import { campaignStatus } from "../../utils/modules/mail/campaign";

/** GET /api/admin/mail — duyuru postasının durumu (yalnızca site sahibi) */
export default defineEventHandler(async (event) => {
  if ((await requireUser(event)) !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "private, no-store");
  return campaignStatus();
});
