import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireCap } from "../../utils/modules/auth/roles";
import { deleteUserPrivate } from "../../utils/modules/users/privateFields";

/** DELETE /api/admin/user-private?uid= — yönetim: silinen üyenin gizli kaydı da silinir */
export default defineEventHandler(async (event) => {
  // Hesap silme / yasaklama yetkisi
  await requireCap(event, "ban");
  const uid = String(getQuery(event).uid || "");
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid) || uid === SERVER_OWNER_UID)
    throw createError({ statusCode: 400, statusMessage: "bad_uid" });
  await deleteUserPrivate(uid);
  return { ok: true };
});
