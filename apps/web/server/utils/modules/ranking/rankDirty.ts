import { adminConfig, fsCommit, type AdminConfig, type WriteOp } from "../../infra/firestoreAdmin";

/**
 * "Puanı yeniden hesaplanmalı" işareti — rank-recompute cron'u bu oyuncuyu
 * RANK_EVERY_MS (2 saat) beklemeden bir sonraki turda (≤ 15 dk) hesaplar.
 *
 * Silinmez: cron, işaret son hesaplamadan (rank_scan_state.computedAt) yeniyse
 * oyuncuyu sıraya alır. Hesap sırasında gelen yeni işaret böylece kaybolmaz.
 */
export const RANK_DIRTY_COLL = "rank_dirty";

export type RankDirtyReason = "achievement" | "companion_sync" | "quiz";

export function rankDirtyOp(uid: string, reason: RankDirtyReason, now = Date.now()): WriteOp {
  return {
    type: "set",
    path: `${RANK_DIRTY_COLL}/${uid}`,
    data: { uid, atMs: now, reason },
  };
}

/** En iyi çaba: işaret yazılamazsa 2 saatlik normal döngü yine hesaplar */
export async function markRankDirty(
  uid: string,
  reason: RankDirtyReason,
  cfg: AdminConfig = adminConfig()
) {
  await fsCommit([rankDirtyOp(uid, reason)], cfg).catch((e) =>
    console.warn("[rank] dirty mark failed", reason, String(e?.message || e).slice(0, 120))
  );
}
