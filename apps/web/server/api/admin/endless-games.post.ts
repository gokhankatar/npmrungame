/** POST /api/admin/endless-games { action: "remove" | "restore" | "add", key?, name? } — yalnızca site sahibi */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { changeEndless } from "../../utils/modules/library/endlessConfig";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "owner_only" });
  rateLimit(`endless:${uid}`, 30, 60_000);
  const body = (await readBody(event)) || {};
  const action = String(body.action || "");
  if (!["remove", "restore", "add"].includes(action)) throw createError({ statusCode: 400, statusMessage: "bad_action" });
  const o = await changeEndless({ action: action as "remove" | "restore" | "add", key: body.key ? String(body.key).slice(0, 120) : undefined, name: body.name ? String(body.name) : undefined });
  return { ok: true, removed: o.removed.length, added: o.added.length };
});
