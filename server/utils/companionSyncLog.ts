import type { Platform } from "../../shared/platforms/types";
import { connectionId } from "./companion";
import {
  adminConfig,
  FirestoreError,
  fsCommit,
  fsGetMeta,
  type AdminConfig,
} from "./firestoreAdmin";

/**
 * Connector senkron günlüğü — kullanıcı "Senkronizasyonlar" sayfasında görür.
 * Tek belge / kullanıcı+platform: son LOG_MAX olay (yeni → eski).
 * Yalnızca sunucu (admin REST) yazar/okur; istemci kuralı gerekmez.
 */
export const SYNC_LOGS = "companion_sync_logs";
export const LOG_MAX = 30;

export type SyncLogStatus = "uploaded" | "unchanged" | "error";

export type SyncLogEntry = {
  atMs: number;
  status: SyncLogStatus;
  /** Gönderilen / kontrol edilen oyun sayısı */
  count: number | null;
  /** Kısa, kullanıcıya gösterilebilir açıklama (token / gizli değer içermez) */
  message: string | null;
  /** manual: kullanıcı "Şimdi senkronla"; auto: zamanlayıcı */
  trigger: "manual" | "auto" | null;
  deviceName: string | null;
};

export type SyncLogDoc = {
  uid: string;
  platform: Platform;
  /** Connector en son ne zaman çalıştı (gönderim veya kontrol) */
  lastCheckAtMs: number;
  lastStatus: SyncLogStatus | null;
  lastError: string | null;
  entries: SyncLogEntry[];
};

/** Kullanıcıya gösterilecek mesajı sadeleştir: tek satır, kısa, URL/token yok */
export function cleanLogMessage(raw: unknown): string | null {
  let s = String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\b(Bearer|token|secret|key)\b\s*[:=]?\s*\S+/gi, "$1 ***")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!s) return null;
  if (s.length > 180) s = `${s.slice(0, 177)}…`;
  return s;
}

/** X-Sync-Trigger başlığı: connector'ın elle mi otomatik mi çalıştığı */
export function triggerHeader(v: unknown): "manual" | "auto" | null {
  const s = String(v || "").toLowerCase();
  return s === "manual" || s === "auto" ? s : null;
}

export function syncLogPath(uid: string, platform: Platform) {
  return `${SYNC_LOGS}/${connectionId(uid, platform)}`;
}

export async function appendSyncLog(
  uid: string,
  platform: Platform,
  entry: Omit<SyncLogEntry, "atMs"> & { atMs?: number },
  cfg: AdminConfig = adminConfig()
) {
  const path = syncLogPath(uid, platform);
  const row: SyncLogEntry = {
    atMs: entry.atMs ?? Date.now(),
    status: entry.status,
    count: entry.count ?? null,
    message: cleanLogMessage(entry.message),
    trigger: entry.trigger ?? null,
    deviceName: entry.deviceName ? String(entry.deviceName).slice(0, 60) : null,
  };
  // Aynı anda iki yazım olabilir (gönderim + kontrol): iyimser kilit, bir kez yeniden dene
  for (let attempt = 0; attempt < 2; attempt++) {
    const meta = await fsGetMeta(path, cfg);
    const prev = (meta?.data?.entries as SyncLogEntry[] | undefined) || [];
    const entries = [row, ...prev].sort((a, b) => b.atMs - a.atMs).slice(0, LOG_MAX);
    const doc: SyncLogDoc = {
      uid,
      platform,
      lastCheckAtMs: Math.max(row.atMs, Number(meta?.data?.lastCheckAtMs || 0)),
      lastStatus: row.status,
      lastError: row.status === "error" ? row.message : null,
      entries,
    };
    try {
      await fsCommit(
        [
          {
            type: "set",
            path,
            data: doc,
            ...(meta ? { ifUpdateTime: meta.updateTime } : { mustNotExist: true }),
          },
        ],
        cfg
      );
      return;
    } catch (e) {
      if (!(e instanceof FirestoreError) || attempt === 1) throw e;
    }
  }
}

/** Günlük yazımı asıl işi asla bozmasın */
export function appendSyncLogSafe(
  uid: string,
  platform: Platform,
  entry: Omit<SyncLogEntry, "atMs"> & { atMs?: number },
  cfg?: AdminConfig
) {
  return appendSyncLog(uid, platform, entry, cfg).catch((e) =>
    console.warn("[companion] sync log write failed", platform, String(e?.message || e).slice(0, 120))
  );
}
