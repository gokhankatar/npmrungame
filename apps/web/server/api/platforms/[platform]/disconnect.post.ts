import { disconnectPlatform } from "../../../utils/modules/connector/companion";
import { requireUser } from "../../../utils/modules/auth/session";
import { assertCompanionAvailable, platformParam, toHttpError } from "../../../utils/modules/connector/companionHttp";

/** Cihazları iptal eder, companion verisini ve bağlantı durumunu siler (manuel içe aktarılanlar kalır). */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  const platform = platformParam(event);
  const uid = await requireUser(event);
  try {
    await disconnectPlatform(uid, platform);
    return { ok: true };
  } catch (e) {
    toHttpError(e);
  }
});
