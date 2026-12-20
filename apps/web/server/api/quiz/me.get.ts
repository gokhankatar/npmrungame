import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiQuizMe } from "../../utils/modules/quiz/quizApi";

/** GET /api/quiz/me — oyuncunun quiz listesi ve toplam puanı (5 dk Redis) */
export default defineEventHandler((event) => quizHandler(event, (uid) => apiQuizMe(event, uid)));
