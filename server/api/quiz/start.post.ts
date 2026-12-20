import { parseAppId } from "../../utils/modules/quiz/quizBank";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { asLevel } from "~/utils/quiz/quiz";
import { startQuiz } from "../../utils/modules/quiz/quizPlay";

/** POST /api/quiz/start { appId, level } — haftalık denemeyi seçilen zorlukta başlatır ya da kaldığı yerden sürdürür */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    return startQuiz(uid, parseAppId(body?.appId), asLevel(body?.level));
  })
);
