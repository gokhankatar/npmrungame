/**
 * YouTube bölümleme için aylık ücretsiz kota.
 *
 * - Herkese aylık ASR_FREE_MONTHLY video bölümleme hakkı; TR (UTC+3) takvim ayı başında sıfırlanır.
 * - Kanal sahibi (CHANNEL_OWNER_UID) sınırsız: kontrol ve harcama no-op.
 * - `bonus`: yönetimden verilebilen ek hak (yenilenmez; aylık limite eklenir).
 * - Kayıt yt_asr_quota/{uid} = { month, used, bonus, updatedAtMs }. firestore.rules'da yok = istemciye kapalı.
 * - Yalnızca sunucu (generateJob) çağırır: başta ensureAsrQuota (hak yoksa 403), başarılı bölümlemede spendAsrQuota.
 */
import { CHANNEL_OWNER_UID } from "~/utils/games/channelOwnerGames";
import { docGetMeta, docCommit } from "../../infra/docStore";

const path = (uid: string) => `yt_asr_quota/${uid}`;
/** Herkese aylık ücretsiz video bölümleme hakkı */
export const ASR_FREE_MONTHLY = 10;
/** Sahipte arayüzde gösterilen "sınırsız" sayısı */
const UNLIMITED = 999999;
const MAX_TRIES = 6;

type QuotaDoc = { month?: string; used?: number; bonus?: number };

/** TR (UTC+3) takvim ayı anahtarı: "YYYY-MM" */
function monthKeyTR(now = Date.now()): string {
  const d = new Date(now + 3 * 3600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Ayın bitişi = bir sonraki TR ayının başı (ISO). "2026-12" → 2026-12-31T21:00:00Z (TR 2027-01-01 00:00). */
function monthRenewAt(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 1) - 3 * 3600_000).toISOString();
}

const usedOf = (d: QuotaDoc | null | undefined, month: string) =>
  d?.month === month ? Math.max(0, Math.floor(Number(d?.used) || 0)) : 0;
const bonusOf = (d: QuotaDoc | null | undefined) => Math.max(0, Math.floor(Number(d?.bonus) || 0));

export type AsrQuota = {
  unlimited: boolean;
  limit: number;
  used: number;
  left: number;
  month: string;
  renewAt: string;
};

export async function asrQuotaMe(uid: string): Promise<AsrQuota> {
  const month = monthKeyTR();
  if (uid === CHANNEL_OWNER_UID) {
    return { unlimited: true, limit: UNLIMITED, used: 0, left: UNLIMITED, month, renewAt: monthRenewAt(month) };
  }
  const meta = await docGetMeta(path(uid));
  const used = usedOf(meta?.data, month);
  const limit = ASR_FREE_MONTHLY + bonusOf(meta?.data);
  return { unlimited: false, limit, used, left: Math.max(0, limit - used), month, renewAt: monthRenewAt(month) };
}

/** Hak yoksa 403 asr_quota_exceeded fırlatır (sahip sınırsız → no-op). generateJob başında. */
export async function ensureAsrQuota(uid: string): Promise<void> {
  if (uid === CHANNEL_OWNER_UID) return;
  const q = await asrQuotaMe(uid);
  if (q.left <= 0) {
    throw createError({
      statusCode: 403,
      statusMessage: "asr_quota_exceeded",
      data: { renewAt: q.renewAt, limit: q.limit, used: q.used },
    });
  }
}

/** Bir başarılı bölümlemeyi sayar (sahip sınırsız → no-op). İyimser kilit + yeniden deneme. */
export async function spendAsrQuota(uid: string): Promise<void> {
  if (uid === CHANNEL_OWNER_UID) return;
  const month = monthKeyTR();
  for (let attempt = 1; ; attempt++) {
    const meta = await docGetMeta(path(uid));
    const used = usedOf(meta?.data, month);
    const data = { month, used: used + 1, bonus: bonusOf(meta?.data), updatedAtMs: Date.now() };
    try {
      await docCommit([
        {
          type: "set",
          path: path(uid),
          data,
          mask: ["month", "used", "bonus", "updatedAtMs"],
          ...(meta ? { ifRev: meta.rev } : { mustNotExist: true }),
        },
      ]);
      return;
    } catch (e) {
      if (attempt >= MAX_TRIES) throw e;
      await new Promise((r) => setTimeout(r, 60 * attempt + Math.random() * 60));
    }
  }
}
