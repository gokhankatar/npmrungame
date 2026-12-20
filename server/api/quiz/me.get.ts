import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { quizMe } from "../../utils/modules/quiz/quizPlay";

/** GET /api/quiz/me — oyuncunun quiz listesi ve toplam puanı (5 dk Redis) */
export default defineEventHandler((event) => quizHandler(event, quizMe));
