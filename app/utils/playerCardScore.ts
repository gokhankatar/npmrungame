import {
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { normalizePlayerCardGrade } from "~/utils/psnYearScore";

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
    if (
      prevYear === year &&
      Number.isFinite(prevScore) &&
      prevScore > score
    ) {
      return;
    }

    await updateDoc(ref, {
      playerCardScore: score,
      playerCardGrade: normalizePlayerCardGrade(payload.grade, score),
      playerCardYear: year,
      playerCardSource: payload.source,
      playerCardUpdatedAt: serverTimestamp(),
      playerCardUpdatedAtMs: Date.now(),
    });
  } catch (e) {
    console.warn("[playerCardScore] persist failed", e);
  }
}
