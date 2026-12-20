/**
 * Quiz verisi nereden okunur (QUIZ_BACKEND): "firestore" eski sistem, "api" yeni sistem (PostgreSQL),
 * "closed" veri kopyalanırken kısa bakım: kimse quiz başlatamaz ve cevaplayamaz, okuma eskiden sürer.
 * Geçiş oturunca eski yol ve bu dosya silinecek.
 */
const mode = () => String(process.env.QUIZ_BACKEND || "firestore");
export const quizOnApi = () => mode() === "api";
export function assertQuizOpen() {
  if (mode() === "closed") throw createError({ statusCode: 503, statusMessage: "quiz_maintenance" });
}
