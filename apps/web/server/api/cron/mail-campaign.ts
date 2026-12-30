import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runCampaign } from "../../utils/modules/mail/campaign";

/** Yarım saatte bir: açıksa platform bağlamamış üyelere hatırlatma (yönetim > Mail deneme). Masaüstü duyurusu buradan gitmez */
export default defineEventHandler((event) => {
  assertCronRequest(event);
  return runCampaign("link");
});
