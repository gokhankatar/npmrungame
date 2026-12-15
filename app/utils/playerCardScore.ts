import {
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { normalizePlayerCardGrade } from "~/utils/psnYearScore";
import {
  computeRankPoints,
  RANK_VERSION,
  type RankStats,
} from "~/utils/rankScore";

export type PlayerCardScoreSource = "combined" | "steam" | "psn" | "xbox";

export type PlayerCardScorePayload = {
  score: number;
  grade: string;
  year: number;
  source: PlayerCardScoreSource;
  /** Keşfet "En İyi Oyuncular" puanı için ham sayılar */
  rank?: RankStats;
};

/**
 * Oyuncu skor kartı üretildiğinde Keşfet sıralaması için profilde sakla.
 * Aynı yıl için daha yüksek skor varsa üzerine yazma.
 */
export async function persistPlayerCardScore(
  firestore: Firestore,
  uid: string,
  payload: PlayerCardScorePayload
) {
  const id = String(uid || "").trim();
  if (!id || !firestore) return;

  const score = Math.max(
    0,
    Math.min(100, Math.round(Number(payload.score) || 0))
  );
  const year = Math.round(Number(payload.year) || 0);
  if (!year) return;

  const ref = doc(firestore, "registered_users", id);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const prev = snap.data() as Record<string, unknown>;
    const prevYear = Number(prev.playerCardYear || 0);
    const prevScore = Number(prev.playerCardScore || 0);
    const keepLegacy =
      prevYear === year && Number.isFinite(prevScore) && prevScore > score;

    const update: Record<string, unknown> = {};
    if (!keepLegacy) {
      update.playerCardScore = score;
      update.playerCardGrade = normalizePlayerCardGrade(payload.grade, score);
      update.playerCardYear = year;
      update.playerCardSource = payload.source;
      update.playerCardUpdatedAt = serverTimestamp();
      update.playerCardUpdatedAtMs = Date.now();
    }

    if (payload.rank) {
      const points = computeRankPoints(payload.rank);
      const prevPts = Number(prev.playerRankPoints || 0);
      const prevRankYear = Number(prev.playerRankYear || 0);
      const prevVersion = Number(prev.playerRankVersion || 1);
      // Eski sürüm (v1) hesaplar yeni formülle her durumda üzerine yazılır
      const keepRank =
        prevVersion >= RANK_VERSION &&
        prevRankYear === year &&
        Number.isFinite(prevPts) &&
        prevPts > points;
      if (!keepRank && points > 0) {
        update.playerRankPoints = points;
        update.playerRankYear = year;
        update.playerRankVersion = RANK_VERSION;
        update.playerRankStats = {
          platinum: Math.round(payload.rank.platinum || 0),
          gold: Math.round(payload.rank.gold || 0),
          silver: Math.round(payload.rank.silver || 0),
          bronze: Math.round(payload.rank.bronze || 0),
          hours: Math.round(payload.rank.hours || 0),
          games: Math.round(payload.rank.games || 0),
          platforms: Math.round(payload.rank.platforms || 0),
        };
        update.playerRankUpdatedAtMs = Date.now();
      }
    }

    if (!Object.keys(update).length) return;
    await updateDoc(ref, update);
  } catch (e) {
    console.warn("[playerCardScore] persist failed", e);
  }
}
