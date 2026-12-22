/** GET /api/referral/me — kendi kayıt kodun ve kodunla katılan kişi sayısı */
import { requireUser } from "../../utils/modules/auth/session";
import { invitedCount, myCode } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const [code, invited] = await Promise.all([myCode(uid), invitedCount(uid)]);
  return { code, invited };
});
