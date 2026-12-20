import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiAnswer } from "../../utils/modules/quiz/quizApi";
import { assertQuizOpen, quizOnApi } from "../../utils/modules/quiz/quizMode";
import { answerQuestion } from "../../utils/modules/quiz/quizPlay";

/** POST /api/quiz/answer { attemptId, index, choice } — choice null: boş / süre doldu */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    const choice = [0, 1, 2, 3].includes(body?.choice) ? (body.choice as number) : null;
    const attemptId = String(body?.attemptId || "").slice(0, 200);
    const index = Number(body?.index);
    assertQuizOpen();
    return quizOnApi() ? apiAnswer(event, uid, { attemptId, index, choice }) : answerQuestion(uid, attemptId, index, choice);
  })
);
