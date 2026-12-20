import { revokeDevice } from "../../../utils/modules/connector/companion";
import { requireUser } from "../../../utils/modules/auth/session";
import { assertCompanionAvailable, toHttpError } from "../../../utils/modules/connector/companionHttp";

/** Kullanıcı kendi cihazını iptal eder; belirteç anında geçersizleşir. */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  const uid = await requireUser(event);
  const id = String(getRouterParam(event, "id") || "");
  try {
    await revokeDevice(uid, id);
    return { ok: true };
  } catch (e) {
    toHttpError(e);
  }
});
