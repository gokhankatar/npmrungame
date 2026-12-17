import { parseAppId } from "../../utils/quizBank";
import { quizHandler } from "../../utils/quizHttp";
import { startQuiz } from "../../utils/quizPlay";

/** POST /api/quiz/start { appId } — haftalık denemeyi başlatır ya da kaldığı yerden sürdürür */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    return startQuiz(uid, parseAppId(body?.appId));
  })
);
