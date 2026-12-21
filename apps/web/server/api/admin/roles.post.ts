import { normalizeRolePerms } from "../../../../../packages/shared/src/rolePerms";
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { rolePerms, saveRolePerms } from "../../utils/modules/auth/roles";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

/** POST /api/admin/roles {perms} — yalnızca site sahibi: yetki tablosunu kaydeder (api en geç 30 sn'de uygular) */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`roles:${uid}`, 30, 60_000);
  const body = await readBody<{ perms?: unknown }>(event);
  if (!body?.perms || typeof body.perms !== "object") throw createError({ statusCode: 400, statusMessage: "bad_body" });
  await saveRolePerms(normalizeRolePerms(body.perms));
  return { perms: await rolePerms(true) };
});
