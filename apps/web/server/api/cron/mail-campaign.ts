import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runCampaign } from "../../utils/modules/mail/campaign";

/** Dakikada bir: başlatılmış duyuru varsa sıradaki üyelere gönderir (admin panelindeki "Duyuru postası") */
export default defineEventHandler((event) => {
  assertCronRequest(event);
  return runCampaign();
});
