import { CONNECTIONS, connectionId, listDevices } from "../../../utils/modules/connector/companion";
import { fsGet, firestoreAdminConfigured } from "../../../utils/infra/firestoreAdmin";
import { platformParam, requireUser, toHttpError } from "../../../utils/modules/connector/companionHttp";

/**
 * Platform bağlantı durumu + bayraklar. Doğrudan sağlayıcı erişimi her zaman
 * `permission_required` döner (yetkili istemci yapılandırılmadan açılmaz).
 */
export default defineEventHandler(async (event) => {
  const platform = platformParam(event);
  const uid = await requireUser(event);
  const cfg = useRuntimeConfig(event) as any;
  const companionEnabled = !!cfg.enableCompanionSync && firestoreAdminConfigured();

  const direct = {
    state: "permission_required" as const,
    reason:
      platform === "epic"
        ? "Epic'in oyuncu kütüphanesi için resmi, üçüncü tarafa açık bir istemci yok; launcher kimliğini taklit etmiyoruz."
        : "Nintendo hesabı için resmi, üçüncü tarafa açık bir geçmiş API'si yok; Nintendo uygulamasının kimliğini taklit etmiyoruz.",
  };

  if (!companionEnabled) {
    return { platform, direct, companion: { enabled: false }, connection: null, devices: [] };
  }
  try {
    const conn = await fsGet(`${CONNECTIONS}/${connectionId(uid, platform)}`);
    const devices = await listDevices(uid, platform);
    setResponseHeader(event, "Cache-Control", "private, no-store");
    return {
      platform,
      direct,
      companion: { enabled: true },
      connection: conn
        ? {
            state: conn.state,
            source: conn.source,
            lastSyncAtMs: conn.lastSyncAtMs,
            count: conn.count,
            capabilities: conn.capabilities,
            warnings: conn.warnings,
            deviceName: conn.deviceName,
          }
        : null,
      devices,
    };
  } catch (e) {
    toHttpError(e);
  }
});
