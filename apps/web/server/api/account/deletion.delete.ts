/** DELETE /api/account/deletion — bekleyen hesap silme talebini geri çeker */
import { requireUser } from "../../utils/modules/auth/session";
import { cancelDeletion } from "../../utils/modules/account/accountDeletion";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  return { cancelled: await cancelDeletion(uid) };
});
