import { randomInt } from "node:crypto";
import { QUIZ_LEVELS, quizMix, type QuizLevel, type QuizSource } from "@npmrungame/shared/quiz";

export type BankRow = {
  id: string;
  text: string;
  options: string[];
  answer: number;
  level: number;
  sourceTitle: string;
  sourceUrl: string;
};
/** Oyuncunun önündeki soru: şıkları karılmış, doğru cevap sunucuda kalır */
export type SessionQuestion = { id: string; text: string; options: string[]; answer: number; source: QuizSource };

function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function toSession(q: BankRow): SessionQuestion {
  const order = shuffle([0, 1, 2, 3]);
  return {
    id: q.id,
    text: q.text,
    options: order.map((i) => q.options[i]!),
    answer: order.indexOf(q.answer),
    source: { title: q.sourceTitle, url: q.sourceUrl },
  };
}

/** Seçilen zorluğun 8 sorusu, kolaydan zora; görülmemiş soru yetmiyorsa null */
export function pickQuestions(unseen: readonly BankRow[], level: QuizLevel): SessionQuestion[] | null {
  const pools = QUIZ_LEVELS.map((l) => unseen.filter((q) => q.level === l));
  const mix = quizMix(pools.map((p) => p.length), level);
  return mix && pools.flatMap((p, i) => shuffle(p).slice(0, mix[i]).map(toSession));
}
