import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { apiQuizMe } from "../../utils/modules/quiz/quizApi";
import { quizOnApi } from "../../utils/modules/quiz/quizMode";
import { quizMe } from "../../utils/modules/quiz/quizPlay";

/** GET /api/quiz/me — oyuncunun quiz listesi ve toplam puanı (5 dk Redis) */
export default defineEventHandler((event) => quizHandler(event, (uid) => (quizOnApi() ? apiQuizMe(event, uid) : quizMe(uid))));
