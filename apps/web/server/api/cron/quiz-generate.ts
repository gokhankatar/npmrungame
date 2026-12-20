/**
 * Quiz sorusu üretimi — worker 6 saatte bir çağırır; her çağrıda en fazla 1 oyun,
 * 1 yapay zekâ isteği. Kurulum: docs/quiz.md
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { apiGenerateRound } from "../../utils/modules/quiz/quizApi";
import { quizTargets } from "../../utils/modules/quiz/quizTargets";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return apiGenerateRound(await quizTargets());
});
