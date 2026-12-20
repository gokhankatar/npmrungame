import type { QuizTarget } from "./quiz-sources.js";

export const QUIZ_GENERATE = "quiz-generate";
/** targets: aday oyunlar, sıradaki seçilir; only: yalnızca o eser, beklemeden */
export type QuizGenerateJob = { targets: QuizTarget[] } | { only: QuizTarget };
export type QuizGenerateResult = {
  ok: boolean;
  skipped?: "not_configured" | "locked" | "not_due";
  game?: string;
  asked?: number;
  added?: number;
  error?: string;
};
