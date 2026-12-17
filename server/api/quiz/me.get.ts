import { quizHandler } from "../../utils/quizHttp";
import { quizMe } from "../../utils/quizPlay";

/** GET /api/quiz/me — oyuncunun quiz listesi ve toplam puanı (5 dk Redis) */
export default defineEventHandler((event) => quizHandler(event, quizMe));
