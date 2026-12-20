import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiResults } from "../../utils/modules/quiz/quizApi";

/** GET /api/admin/quiz-results — kim hangi quizden kaç puan aldı, en yeni üstte (yalnızca site sahibi) */
export default defineEventHandler((event) => quizHandler(event, async () => ({ rows: await apiResults(event) }), { owner: true }));
