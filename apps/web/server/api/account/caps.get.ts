import { userCaps } from "../../utils/modules/auth/roles";
import { requireUser } from "../../utils/modules/auth/session";

/** GET /api/account/caps — giriş yapanın yönetim yetkileri (menü ve sayfalar için; asıl denetim sunucuda) */
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "private, no-store");
  return userCaps(await requireUser(event));
});
