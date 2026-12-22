/** GET /api/account/deletion — oyuncunun kendi hesap silme talebi (yoksa null) */
import { requireUser } from "../../utils/modules/auth/session";
import { getDeletion } from "../../utils/modules/account/accountDeletion";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  setHeader(event, "Cache-Control", "private, no-store");
  const rec = await getDeletion(uid);
  return rec && rec.status === "pending" ? { pending: true, at: rec.at, reasons: rec.reasons } : { pending: false };
});
