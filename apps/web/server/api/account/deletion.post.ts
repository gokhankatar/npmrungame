/** POST /api/account/deletion { reasons, other } — hesap silme talebi; site sahibi onaylayınca hesap silinir */
import { checkDeletionInput } from "~/utils/account/deletion";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { requestDeletion } from "../../utils/modules/account/accountDeletion";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`account:deletion:${uid}`, 5, 10 * 60_000);
  const body = (await readBody(event).catch(() => ({}))) || {};
  const input = checkDeletionInput(body.reasons, body.other);
  if (typeof input === "string") throw createError({ statusCode: 400, statusMessage: input });
  const rec = await requestDeletion(uid, input);
  return { pending: true, at: rec.at, reasons: rec.reasons };
});
