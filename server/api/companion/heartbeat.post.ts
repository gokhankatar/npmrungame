import { authenticateDevice } from "../../utils/modules/connector/companion";
import { assertCompanionAvailable, rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { appendSyncLog, triggerHeader } from "../../utils/modules/connector/companionSyncLog";

/**
 * Connector → "çalıştım" bildirimi (veri göndermediği durumlar için).
 * - status "unchanged": kontrol etti, değişiklik yok → gönderim atlandı
 * - status "error": Epic / Nintendo tarafında hata (ör. oturum düştü)
 * Başarılı veri gönderimi zaten /snapshots tarafından günlüğe yazılır.
 * Authorization: Bearer <cihaz belirteci> · X-Sync-Trigger: manual | auto
 */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  try {
    const device = await authenticateDevice(String(getHeader(event, "authorization") || ""));
    // Zamanlayıcı en sık ~20 dk'da bir çalışır; elle denemelere pay bırak
    rateLimit(`hb:${device.id}`, 20, 60 * 60 * 1000);

    const body = (await readBody(event).catch(() => null)) as Record<string, unknown> | null;
    const status = body?.status === "error" ? "error" : body?.status === "unchanged" ? "unchanged" : null;
    if (!status) throw createError({ statusCode: 400, statusMessage: "bad_status" });
    const count = Number(body?.count);

    await appendSyncLog(device.uid, device.platform, {
      status,
      count: Number.isFinite(count) && count >= 0 ? Math.round(count) : null,
      message: status === "error" ? String(body?.message || "Bilinmeyen hata") : null,
      trigger: triggerHeader(getHeader(event, "x-sync-trigger")),
      deviceName: device.name,
    });
    setResponseHeader(event, "Cache-Control", "no-store");
    return { ok: true };
  } catch (e) {
    toHttpError(e);
  }
});
