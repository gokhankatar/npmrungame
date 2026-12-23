/**
 * POST /api/admin/mail-demo { id, reason? } — yalnızca site sahibi. Seçilen posta türünün örneği
 * site sahibinin kendi adresine gider (başka alıcı seçilemez).
 */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser, siteOrigin } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { isMailDemo, sendMailDemo } from "../../utils/modules/mail/mailDemo";
import { getUser } from "../../utils/modules/users/privateFields";
import { isGiftRejectReason } from "~/utils/referral/referral";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!SERVER_OWNER_UID || uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit("admin-mail-demo", 20, 10 * 60_000);
  const body = (await readBody(event).catch(() => null)) || {};
  if (!isMailDemo(body.id)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  const me = await getUser(uid);
  const to = String(me?.email || "").trim();
  if (!to) throw createError({ statusCode: 409, statusMessage: "no_email" });
  const name = [me?.firstName, me?.lastName].filter(Boolean).join(" ").trim() || String(me?.displayName || me?.username || "Oyuncu");
  try {
    await sendMailDemo(body.id, uid, to, name, siteOrigin(event), isGiftRejectReason(body.reason) ? body.reason : undefined);
  } catch (e: any) {
    if (e?.statusCode === 409) throw e;
    console.error("[mail-demo] gitmedi:", body.id, String(e?.code || e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "mail_failed" });
  }
  return { ok: true, to };
});
