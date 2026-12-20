import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { asLevel } from "~/utils/quiz/quiz";
import { apiStart } from "../../utils/modules/quiz/quizApi";
import { parseAppId } from "../../utils/modules/quiz/quizCards";

/** POST /api/quiz/start { appId, level } — haftalık denemeyi seçilen zorlukta başlatır ya da kaldığı yerden sürdürür */
export default defineEventHandler((event) =>
  quizHandler(event, async (uid) => {
    const body = await readBody(event);
    return apiStart(event, uid, { appId: parseAppId(body?.appId), level: asLevel(body?.level) });
  })
);
