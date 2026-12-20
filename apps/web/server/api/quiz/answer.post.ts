import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiAnswer } from "../../utils/modules/quiz/quizApi";

/** POST /api/quiz/answer { attemptId, index, choice } — choice null: boş / süre doldu */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    const choice = [0, 1, 2, 3].includes(body?.choice) ? (body.choice as number) : null;
    return apiAnswer(event, uid, { attemptId: String(body?.attemptId || "").slice(0, 200), index: Number(body?.index), choice });
  })
);
