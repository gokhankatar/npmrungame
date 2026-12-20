import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiNext } from "../../utils/modules/quiz/quizApi";
import { assertQuizOpen, quizOnApi } from "../../utils/modules/quiz/quizMode";
import { nextQuestion } from "../../utils/modules/quiz/quizPlay";

/** POST /api/quiz/next { attemptId } — sıradaki soru (doğru cevap gönderilmez) */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    const attemptId = String(body?.attemptId || "").slice(0, 200);
    assertQuizOpen();
    return quizOnApi() ? apiNext(event, attemptId) : nextQuestion(uid, attemptId);
  })
);
