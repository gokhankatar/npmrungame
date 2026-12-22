/** POST /api/referral/claim { code } — yeni üye kayıt kodunu girer (hesap açıldıktan sonra 7 gün içinde, bir kez) */
import { isRefCode, normalizeRefCode } from "~/utils/referral/referral";
import { requireUser, siteOrigin } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { claimCode } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`referral-claim:${uid}`, 10, 10 * 60_000);
  const code = normalizeRefCode(((await readBody(event).catch(() => null)) || {}).code);
  if (!isRefCode(code)) throw createError({ statusCode: 400, statusMessage: "bad_code" });
  return claimCode(uid, code, siteOrigin(event));
});
