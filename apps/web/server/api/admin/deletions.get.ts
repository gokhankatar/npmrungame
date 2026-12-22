/** GET /api/admin/deletions — hesap silme talepleri (yalnızca site sahibi) */
import { userCaps } from "../../utils/modules/auth/roles";
import { requireUser } from "../../utils/modules/auth/session";
import { listDeletions } from "../../utils/modules/account/accountDeletion";

export default defineEventHandler(async (event) => {
  const { owner } = await userCaps(await requireUser(event));
  if (!owner) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "private, no-store");
  return { items: await listDeletions() };
});
