import type { Platform } from "../../../../shared/platforms/types";
import { connectionId } from "./companion";
import {
  adminConfig,
  FirestoreError,
  fsCommit,
  fsGetMeta,
  type AdminConfig,
} from "../../infra/firestoreAdmin";

/**
 * Connector senkron günlüğü — kullanıcı "Senkronizasyonlar" sayfasında görür.
 * Tek belge / kullanıcı+platform: son 48 saatin olayları (yeni → eski).
 * Eskiler yeni olay yazılırken ve sayfa açılınca silinir.
 * Yalnızca sunucu (admin REST) yazar/okur; istemci kuralı gerekmez.
 */
export const SYNC_LOGS = "companion_sync_logs";
export const LOG_TTL_MS = 48 * 60 * 60 * 1000;
/** Üst sınır: 20 dk'da bir otomatik senkron 48 saatte 144 olay eder; gerisi elle senkron payı */
export const LOG_MAX = 200;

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

/** 48 saatten yeni olaylar, yeni → eski */
export function freshLogEntries(entries: unknown, now = Date.now()): SyncLogEntry[] {
  return ((Array.isArray(entries) ? entries : []) as SyncLogEntry[])
    .filter((e) => Number(e?.atMs) > now - LOG_TTL_MS)
    .sort((a, b) => b.atMs - a.atMs)
    .slice(0, LOG_MAX);
}

/** Günlüğü okur; süresi dolmuş olay varsa belgeden de siler (araya yeni yazım girerse dokunmaz) */
export async function readSyncLog(uid: string, platform: Platform, cfg: AdminConfig = adminConfig()) {
  const path = syncLogPath(uid, platform);
  const meta = await fsGetMeta(path, cfg);
  if (!meta) return null;
  const doc = meta.data as Partial<SyncLogDoc>;
  const entries = freshLogEntries(doc.entries);
  if (entries.length < (doc.entries?.length || 0)) {
    await fsCommit(
      [{ type: "set", path, data: { entries }, updateMask: ["entries"], ifUpdateTime: meta.updateTime }],
      cfg
    ).catch(() => {});
  }
  return { ...doc, entries };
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
    const entries = freshLogEntries([row, ...prev]);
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
