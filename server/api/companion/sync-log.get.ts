import { CONNECTIONS, connectionId, listDevices } from "../../utils/companion";
import { requireUser, toHttpError } from "../../utils/companionHttp";
import { syncLogPath, type SyncLogEntry } from "../../utils/companionSyncLog";
import { firestoreAdminConfigured, fsGet } from "../../utils/firestoreAdmin";
import type { Platform } from "../../../shared/platforms/types";

const PLATFORMS: Platform[] = ["epic", "nintendo"];

/**
 * Kullanıcının Epic / Nintendo connector senkron durumu + günlüğü.
 * Bağlı olmayan platform `linked: false` döner (sayfa / menü gizler).
 */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const cfg = useRuntimeConfig(event) as any;
  setResponseHeader(event, "Cache-Control", "private, no-store");
  if (!cfg.enableCompanionSync || !firestoreAdminConfigured()) {
    return { enabled: false, platforms: [] };
  }
  try {
    const platforms = await Promise.all(
      PLATFORMS.map(async (platform) => {
        const [conn, log, devices] = await Promise.all([
          fsGet(`${CONNECTIONS}/${connectionId(uid, platform)}`),
          fsGet(syncLogPath(uid, platform)),
          listDevices(uid, platform),
        ]);
        const linked = !!conn || devices.length > 0;
        if (!linked) return { platform, linked: false as const };
        const entries = ((log?.entries as SyncLogEntry[] | undefined) || []).slice(0, 30);
        return {
          platform,
          linked: true as const,
          /** Son başarılı veri gönderimi (siteye yansıyan veri) */
          lastUploadAtMs: Number(conn?.lastSyncAtMs || 0) || null,
          /** Connector'ın son çalışması (gönderim veya "değişiklik yok" kontrolü) */
          lastCheckAtMs: Number(log?.lastCheckAtMs || 0) || null,
          lastStatus: (log?.lastStatus as string | null) ?? null,
          lastError: (log?.lastError as string | null) ?? null,
          gameCount: Number(conn?.count || 0),
          devices: devices.map((d) => ({
            name: d.name,
            lastSeenAtMs: d.lastSeenAtMs || null,
          })),
          entries,
        };
      })
    );
    return { enabled: true, platforms };
  } catch (e) {
    toHttpError(e);
  }
});
