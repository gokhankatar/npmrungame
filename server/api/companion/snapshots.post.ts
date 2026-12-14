import { authenticateDevice, ingest } from "../../utils/companion";
import { assertCompanionAvailable, rateLimit, toHttpError } from "../../utils/companionHttp";
import { INGEST_LIMITS } from "../../../shared/platforms/ingest";

/**
 * Companion → normalize edilecek geçmiş/kütüphane yükü.
 * Authorization: Bearer <cihaz belirteci> · Idempotency-Key: <rastgele>
 * Sunucu yükü kendisi normalize eder; "doğrulanmış" bayrağı cihazdan kabul edilmez.
 */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  try {
    const device = await authenticateDevice(String(getHeader(event, "authorization") || ""));
    rateLimit(`snap:${device.id}`, 30, 60 * 60 * 1000);

    const len = Number(getHeader(event, "content-length") || 0);
    if (len > INGEST_LIMITS.maxBytes) throw createError({ statusCode: 413, statusMessage: "too_large" });
    const raw = await readRawBody(event, "utf8");
    if (!raw || raw.length > INGEST_LIMITS.maxBytes) {
      throw createError({ statusCode: 413, statusMessage: "too_large" });
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      throw createError({ statusCode: 400, statusMessage: "bad_json" });
    }
    const syncId = String(getHeader(event, "idempotency-key") || "");
    setResponseHeader(event, "Cache-Control", "no-store");
    return await ingest(device, body, syncId);
  } catch (e) {
    toHttpError(e);
  }
});
