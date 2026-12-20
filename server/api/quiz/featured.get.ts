import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { isPlayable, readIndex } from "../../utils/modules/quiz/quizBank";
import { QUIZ_KINDS, quizKind } from "~/utils/quiz/quizMedia";
import { openLevels, type QuizFeatured } from "~/utils/quiz/quiz";

/** GET /api/quiz/featured — Keşfet'te ziyaretçiye gösterilen en yeni birer oyun, film ve dizi quizi (herkese açık; soru içermez) */
export default defineEventHandler(async (event): Promise<QuizFeatured> => {
  if (!firestoreAdminConfigured()) return { total: 0, games: [] };
  try {
    const list = (await readIndex()).filter((r) => isPlayable(r)).sort((a, b) => b.generatedAtMs - a.generatedAtMs);
    setHeader(event, "Cache-Control", "public, max-age=60, s-maxage=60, stale-while-revalidate=300");
    return {
      total: list.length,
      games: QUIZ_KINDS.flatMap((k) => list.find((r) => quizKind(r.appId) === k) || []).map(({ appId, name, header, poster, approved, generatedAtMs }) => ({
        appId, name, header, poster, hours: 0, recent: false, at: generatedAtMs, state: "ready", open: openLevels(approved), level: 2, cleared: 0, points: 0, correct: 0,
      })),
    };
  } catch (e: any) {
    console.error("[quiz] featured failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "quiz_failed" });
  }
});
