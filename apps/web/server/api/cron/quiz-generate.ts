/**
 * Quiz sorusu üretimi — worker 6 saatte bir çağırır; her çağrıda en fazla 1 oyun,
 * 1 yapay zekâ isteği. Kurulum: docs/quiz.md
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { apiAutoApproveStale, apiGenerateRound, clearQuizLists } from "../../utils/modules/quiz/quizApi";
import { quizTargets } from "../../utils/modules/quiz/quizTargets";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  const gen = await apiGenerateRound(await quizTargets());
  // 24 saati geçen onay bekleyen sorular otomatik yayınlanır (sahip unutursa). Onaylanınca listeler tazelenir.
  const { approved } = await apiAutoApproveStale().catch(() => ({ approved: 0 }));
  if (approved > 0) clearQuizLists();
  return { ...gen, autoApproved: approved };
});
