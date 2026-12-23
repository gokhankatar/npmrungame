/**
 * POST /api/referral/admin { action, uid } ya da { action, uids: [...] } — yalnızca site sahibi.
 * action: approve | reject (onay bekleyen), remove | restore (katılımcı). Toplu işlem en çok 100 üye.
 * warn: bekleyen üyeye "platform bağla" uyarısı (e-posta + bildirim); bağlayınca istek kendiliğinden onaylanır.
 * reject için `reason`: hazır ret gerekçelerinden biri (GIFT_REJECT_REASONS); üyeye e-postayla gider.
 */
import { SERVER_OWNER_UID } from "../../utils/integrations/ga4/ga4";
import { requireUser, siteOrigin } from "../../utils/modules/auth/session";
import { moderateEntrant, type GiftAction } from "../../utils/modules/referral/referral";
import { isGiftRejectReason } from "~/utils/referral/referral";

const ACTIONS: GiftAction[] = ["approve", "reject", "remove", "restore", "warn"];
const okUid = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{6,128}$/.test(v) && v !== SERVER_OWNER_UID;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!SERVER_OWNER_UID || uid !== SERVER_OWNER_UID) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const body = (await readBody(event).catch(() => null)) || {};
  const action = ACTIONS.includes(body.action) ? (body.action as GiftAction) : null;
  const list: unknown[] = Array.isArray(body.uids) ? body.uids : [body.uid];
  const targets = [...new Set(list.filter(okUid))];
  if (!action || !targets.length || targets.length !== list.length || targets.length > 100) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  if (action === "reject" && !isGiftRejectReason(body.reason)) throw createError({ statusCode: 400, statusMessage: "bad_reason" });
  const reason = action === "reject" ? body.reason : undefined;
  const site = siteOrigin(event);
  if (targets.length === 1) return moderateEntrant(action, targets[0]!, site, reason);
  let done = 0;
  const failed: string[] = [];
  for (const t of targets) {
    try {
      await moderateEntrant(action, t, site, reason);
      done++;
    } catch {
      failed.push(t);
    }
  }
  return { ok: true, done, failed };
});
