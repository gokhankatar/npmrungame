import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { emailTaken } from "../../utils/modules/users/privateFields";

/** POST /api/auth/email-check — kayıt formu: e-posta kullanımda mı (asıl karar Firebase'de, bu yalnızca kolaylık) */
export default defineEventHandler(async (event) => {
  rateLimit(`email-check:${getRequestIP(event, { xForwardedFor: true }) || "unknown"}`, 20, 60_000);
  const email = String((await readBody(event))?.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { taken: false };
  if (!firestoreAdminConfigured()) return { taken: false };
  return { taken: await emailTaken(email) };
});
