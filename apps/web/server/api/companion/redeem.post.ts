import { redeemPairCode } from "../../utils/modules/connector/companion";
import { assertCompanionAvailable, rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";

/** Companion: eşleştirme kodunu cihaz belirtecine çevirir (belirteç yalnızca burada bir kez gösterilir). */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  const ip = getRequestIP(event, { xForwardedFor: true }) || "unknown";
  rateLimit(`redeem:${ip}`, 10, 10 * 60 * 1000);
  const body = await readBody(event).catch(() => ({}));
  try {
    setResponseHeader(event, "Cache-Control", "no-store");
    return await redeemPairCode(String(body?.code || ""), String(body?.deviceName || ""));
  } catch (e) {
    toHttpError(e);
  }
});
