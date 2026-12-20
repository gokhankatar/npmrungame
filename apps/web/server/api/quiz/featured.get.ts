import { apiPlayable } from "../../utils/modules/quiz/quizApi";
import { QUIZ_KINDS, quizKind } from "~/utils/quiz/quizMedia";
import type { QuizFeatured } from "~/utils/quiz/quiz";

/** GET /api/quiz/featured — Keşfet'te ziyaretçiye gösterilen en yeni birer oyun, film ve dizi quizi (herkese açık; soru içermez) */
export default defineEventHandler(async (event): Promise<QuizFeatured> => {
  try {
    const featured = await apiPlayable((all) => QUIZ_KINDS.flatMap((k) => all.find((g) => quizKind(g.appId) === k) || []));
    setHeader(event, "Cache-Control", "public, max-age=60, s-maxage=60, stale-while-revalidate=300");
    return featured;
  } catch (e: any) {
    console.error("[quiz] featured failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "quiz_failed" });
  }
});
