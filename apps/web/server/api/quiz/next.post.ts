import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiNext } from "../../utils/modules/quiz/quizApi";

/** POST /api/quiz/next { attemptId } — sıradaki soru (doğru cevap gönderilmez) */
export default defineEventHandler((event) =>
  quizHandler(event, async () => apiNext(event, String((await readBody(event))?.attemptId || "").slice(0, 200)))
);
