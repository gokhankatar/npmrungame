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

    if (!Object.keys(update).length) return;
    await updateDoc(ref, update);
  } catch (e) {
    console.warn("[playerCardScore] persist failed", e);
  }
}

/**
 * Keşfet "En İyi Oyuncular" puanı (RANK_VERSION, tüm zamanlar) — profile yaz.
 * Çağıran yalnızca eksiksiz taramada çağırır; tüm zamanlar verisi olduğu için
 * yıl kontrolü yok, her başarılı hesap üzerine yazar.
 */
export async function persistPlayerRank(
  firestore: Firestore,
  uid: string,
  stats: RankStats
) {
  const id = String(uid || "").trim();
  if (!id || !firestore) return;
  const points = computeRankPoints(stats);
  if (points <= 0) return;
  try {
    await updateDoc(doc(firestore, "registered_users", id), {
      playerRankPoints: points,
      playerRankVersion: RANK_VERSION,
      playerRankYear: new Date().getFullYear(),
      playerRankStats: {
        platinum: Math.round(stats.platinum || 0),
        gold: Math.round(stats.gold || 0),
        silver: Math.round(stats.silver || 0),
        bronze: Math.round(stats.bronze || 0),
        hours: Math.round(stats.hours || 0),
        games: Math.round(stats.games || 0),
        platforms: Math.round(stats.platforms || 0),
      },
      playerRankUpdatedAtMs: Date.now(),
    });
  } catch (e) {
    console.warn("[playerCardScore] rank persist failed", e);
  }
}
