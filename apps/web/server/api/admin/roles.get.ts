import { DEFAULT_ROLE_PERMS, staffKind } from "../../../../../packages/shared/src/rolePerms";
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { listUsers } from "../../utils/modules/users/privateFields";
import { rolePerms } from "../../utils/modules/auth/roles";
import { requireUser } from "../../utils/modules/auth/session";

/** GET /api/admin/roles — yalnızca site sahibi: rol yetki tablosu, varsayılanlar ve rol başına üye sayısı */
export default defineEventHandler(async (event) => {
  if ((await requireUser(event)) !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  setHeader(event, "Cache-Control", "private, no-store");
  const [perms, users] = await Promise.all([rolePerms(true), listUsers(["role", "username", "displayName", "avatarUrl", "photoURL"]).catch(() => [])]);
  const members: Record<"manager" | "senior", { uid: string; name: string; photo: string | null }[]> = { manager: [], senior: [] };
  for (const u of users) {
    const k = staffKind(u.data.role);
    if (!k || u.id === SERVER_OWNER_UID) continue;
    members[k].push({ uid: u.id, name: String(u.data.displayName || u.data.username || "Oyuncu"), photo: String(u.data.avatarUrl || u.data.photoURL || "") || null });
  }
  return { perms, defaults: DEFAULT_ROLE_PERMS, members };
});
