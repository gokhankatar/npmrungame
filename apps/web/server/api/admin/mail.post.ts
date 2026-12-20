import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { campaignStatus, sendTest, startCampaign, stopCampaign } from "../../utils/modules/mail/campaign";

/** POST /api/admin/mail { action: "test" | "start" | "stop" } — yalnızca site sahibi */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit("admin-mail", 10, 60_000);
  const action = String((await readBody(event))?.action || "");
  if (action === "test") {
    try {
      return { to: await sendTest(uid) };
    } catch (e: any) {
      if (e?.statusCode === 409) throw e;
      console.error("[mail] deneme gitmedi:", String(e?.code || e?.message || e).slice(0, 160));
      throw createError({ statusCode: 502, statusMessage: "mail_failed" });
    }
  }
  if (action === "start") await startCampaign();
  else if (action === "stop") await stopCampaign();
  else throw createError({ statusCode: 400, statusMessage: "bad_action" });
  return campaignStatus();
});
