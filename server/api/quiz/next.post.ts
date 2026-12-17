import { quizHandler } from "../../utils/quizHttp";
import { nextQuestion } from "../../utils/quizPlay";

/** POST /api/quiz/next { attemptId } — sıradaki soru (doğru cevap gönderilmez) */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    return nextQuestion(uid, String(body?.attemptId || "").slice(0, 200));
  })
);
