import { authenticateDevice, ingest, type Device } from "../../utils/modules/connector/companion";
import { assertCompanionAvailable, rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { grantLinkTokensSafe } from "../../utils/modules/play-fit/linkTokens";
import { appendSyncLogSafe, triggerHeader } from "../../utils/modules/connector/companionSyncLog";
import { INGEST_LIMITS } from "../../../shared/platforms/ingest";

/** Sunucu hata kodu → kullanıcının anlayacağı kısa açıklama (Senkronizasyonlar günlüğü) */
const ERROR_TEXT: Record<string, string> = {
  too_frequent: "Çok sık senkron denendi (en az 1 dakika aralık gerekir).",
  rate_limited: "Çok sık senkron denendi; bir süre sonra tekrar denenecek.",
  empty_snapshot_rejected: "Boş kütüphane gönderildi; mevcut veriler korunarak reddedildi.",
  concurrent_sync: "Aynı anda başka bir senkron yayımlandı.",
  revoked_during_sync: "Cihaz bağlantısı senkron sırasında kaldırıldı.",
  too_large: "Gönderilen veri çok büyük.",
  bad_json: "Connector geçersiz veri gönderdi.",
  server_error: "Sunucu hatası.",
};

/**
 * Companion → normalize edilecek geçmiş/kütüphane yükü.
 * Authorization: Bearer <cihaz belirteci> · Idempotency-Key: <rastgele>
 * Sunucu yükü kendisi normalize eder; "doğrulanmış" bayrağı cihazdan kabul edilmez.
 */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  let device: Device | null = null;
  const trigger = triggerHeader(getHeader(event, "x-sync-trigger"));
  try {
    device = await authenticateDevice(String(getHeader(event, "authorization") || ""));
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
    const res = await ingest(device, body, syncId);
    // Ubisoft'ta hesaba girilmez: jeton için en az bir oyun oynanmış olmalı
    if (device.platform === "ubisoft" ? Number(res.played) > 0 : res.count > 0) await grantLinkTokensSafe(device.uid, { platform: device.platform });
    if (!res.idempotent) {
      await appendSyncLogSafe(device.uid, device.platform, {
        status: "uploaded",
        count: res.count,
        message: null,
        trigger,
        deviceName: device.name,
      });
    }
    return res;
  } catch (e) {
    // Yalnızca kimliği doğrulanmış cihazın hatası kullanıcının günlüğüne yazılır
    const code = String((e as any)?.code || (e as any)?.statusMessage || "server_error");
    // rate_limited: sınır aşan her istek için yazım yapma (yazım çoğaltmasın)
    if (device && code !== "rate_limited") {
      await appendSyncLogSafe(device.uid, device.platform, {
        status: "error",
        count: null,
        message: ERROR_TEXT[code] || ERROR_TEXT.server_error,
        trigger,
        deviceName: device.name,
      });
    }
    toHttpError(e);
  }
});
