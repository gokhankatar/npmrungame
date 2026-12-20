import { fsListUsers } from "../../utils/modules/users/privateFields";
import { requireStaff } from "../../utils/modules/users/accountHttp";

/** GET /api/admin/user-emails — yönetim: üye kimliği → e-posta */
export default defineEventHandler(async (event) => {
  await requireStaff(event);
  const emails: Record<string, string> = {};
  for (const u of await fsListUsers(["email"])) if (u.data.email) emails[u.id] = String(u.data.email).trim().toLowerCase();
  return { emails };
});
