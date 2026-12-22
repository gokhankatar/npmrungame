/**
 * Yeni çıkan film, dizi ve oyunlara kendiliğinden quiz — worker günde 3 kez çağırır (sırayla film, dizi, oyun).
 * Her çağrıda en fazla 1 yapım ve 1 yapay zekâ isteği; sorular site sahibinin onayını bekler.
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runQuizDiscover } from "../../utils/modules/quiz/quizDiscover";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runQuizDiscover();
});
