import { parseAppId } from "../../utils/modules/quiz/quizBank";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { asLevel } from "~/utils/quiz/quiz";
import { apiStart } from "../../utils/modules/quiz/quizApi";
import { assertQuizOpen, quizOnApi } from "../../utils/modules/quiz/quizMode";
import { startQuiz } from "../../utils/modules/quiz/quizPlay";

/** POST /api/quiz/start { appId, level } — haftalık denemeyi seçilen zorlukta başlatır ya da kaldığı yerden sürdürür */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    const appId = parseAppId(body?.appId);
    const level = asLevel(body?.level);
    assertQuizOpen();
    return quizOnApi() ? apiStart(event, uid, { appId, level }) : startQuiz(uid, appId, level);
  })
);
