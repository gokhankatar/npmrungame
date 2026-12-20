import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { isPlayable, readIndex } from "../../utils/modules/quiz/quizBank";
import { apiPlayable } from "../../utils/modules/quiz/quizApi";
import { quizOnApi } from "../../utils/modules/quiz/quizMode";
import { QUIZ_KINDS, quizKind } from "~/utils/quiz/quizMedia";
import { openLevels, type QuizFeatured } from "~/utils/quiz/quiz";

const CACHE = "public, max-age=60, s-maxage=60, stale-while-revalidate=300";

/** GET /api/quiz/featured — Keşfet'te ziyaretçiye gösterilen en yeni birer oyun, film ve dizi quizi (herkese açık; soru içermez) */
export default defineEventHandler(async (event): Promise<QuizFeatured> => {
  if (!firestoreAdminConfigured()) return { total: 0, games: [] };
  try {
    if (quizOnApi()) {
      const featured = await apiPlayable((all) => QUIZ_KINDS.flatMap((k) => all.find((g) => quizKind(g.appId) === k) || []));
      setHeader(event, "Cache-Control", CACHE);
      return featured;
    }
    const list = (await readIndex()).filter((r) => isPlayable(r)).sort((a, b) => b.generatedAtMs - a.generatedAtMs);
    setHeader(event, "Cache-Control", CACHE);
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
