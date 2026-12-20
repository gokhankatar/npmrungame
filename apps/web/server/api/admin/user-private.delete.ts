import { fsCommit } from "../../utils/infra/firestoreAdmin";
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireStaff } from "../../utils/modules/users/accountHttp";
import { USER_PRIVATE_COLL } from "../../utils/modules/users/privateFields";

/** DELETE /api/admin/user-private?uid= — yönetim: silinen üyenin gizli kaydı da silinir */
export default defineEventHandler(async (event) => {
  await requireStaff(event);
  const uid = String(getQuery(event).uid || "");
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid) || uid === SERVER_OWNER_UID)
    throw createError({ statusCode: 400, statusMessage: "bad_uid" });
  await fsCommit([{ type: "delete", path: `${USER_PRIVATE_COLL}/${uid}` }]);
  return { ok: true };
});
