import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { answerQuestion } from "../../utils/modules/quiz/quizPlay";

/** POST /api/quiz/answer { attemptId, index, choice } — choice null: boş / süre doldu */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    const choice = [0, 1, 2, 3].includes(body?.choice) ? (body.choice as number) : null;
    return answerQuestion(uid, String(body?.attemptId || "").slice(0, 200), Number(body?.index), choice);
  })
);
