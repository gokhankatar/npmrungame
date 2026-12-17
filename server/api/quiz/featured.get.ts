import { firestoreAdminConfigured } from "../../utils/firestoreAdmin";
import { isPlayable, readIndex } from "../../utils/quizBank";
import type { QuizFeatured } from "~/utils/quiz";

const FEATURED = 5;

/** GET /api/quiz/featured — Keşfet'te ziyaretçiye gösterilen quizler (herkese açık; soru içermez) */
export default defineEventHandler(async (event): Promise<QuizFeatured> => {
  if (!firestoreAdminConfigured()) return { total: 0, games: [] };
  try {
    const list = (await readIndex()).filter(isPlayable).sort((a, b) => b.generatedAtMs - a.generatedAtMs);
    setHeader(event, "Cache-Control", "public, max-age=60, s-maxage=600, stale-while-revalidate=3600");
    return {
      total: list.length,
      games: list.slice(0, FEATURED).map(({ appId, name, header, poster }) => ({
        appId, name, header, poster, hours: 0, recent: false, state: "ready", points: 0, correct: 0,
      })),
    };
  } catch (e: any) {
    console.error("[quiz] featured failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "quiz_failed" });
  }
});
