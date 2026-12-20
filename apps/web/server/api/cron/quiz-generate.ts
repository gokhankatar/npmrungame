/**
 * Quiz sorusu üretimi — Upstash QStash 6 saatte bir çağırır; her çağrıda en fazla 1 oyun,
 * 1 yapay zekâ isteği. Kurulum: docs/quiz.md
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { apiGenerateRound } from "../../utils/modules/quiz/quizApi";
import { assertQuizOpen, quizOnApi } from "../../utils/modules/quiz/quizMode";
import { quizTargets, runQuizGenerate } from "../../utils/modules/quiz/quizGenerate";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  if (!firestoreAdminConfigured()) {
    throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
  }
  assertQuizOpen();
  const targets = await quizTargets();
  return quizOnApi() ? apiGenerateRound(targets) : runQuizGenerate(targets);
});
