/**
 * Quiz sorusu üretimi — Upstash QStash 6 saatte bir çağırır; her çağrıda en fazla 1 oyun,
 * 1 yapay zekâ isteği. Kurulum: docs/quiz.md
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { quizTargets, runQuizGenerate } from "../../utils/modules/quiz/quizGenerate";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  if (!firestoreAdminConfigured()) {
    throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
  }
  return runQuizGenerate(await quizTargets());
});
