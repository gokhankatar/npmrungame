/** Oyun quizi — sunucu ve arayüzün ortak kuralları. Akış: docs/quiz.md */

export type QuizLevel = 1 | 2 | 3;

/** Zorluk → puan (kolay / orta / zor) */
export const QUIZ_POINTS: Record<QuizLevel, number> = { 1: 12, 2: 16, 3: 18 };
/** Bir quizdeki soru dağılımı: 3 kolay + 3 orta + 2 zor = 8 soru, 120 puan */
export const QUIZ_MIX: Record<QuizLevel, number> = { 1: 3, 2: 3, 3: 2 };
export const QUIZ_LEVELS: QuizLevel[] = [1, 2, 3];
export const QUIZ_LENGTH = QUIZ_LEVELS.reduce((s, l) => s + QUIZ_MIX[l], 0);
export const QUIZ_MAX_POINTS = QUIZ_LEVELS.reduce((s, l) => s + QUIZ_MIX[l] * QUIZ_POINTS[l], 0);
export const QUIZ_SECONDS = 20;

export const QUIZ_LEVEL_NAMES: Record<QuizLevel, string> = { 1: "Kolay", 2: "Orta", 3: "Zor" };
export const QUIZ_LEVEL_NAMES_EN: Record<QuizLevel, string> = { 1: "Easy", 2: "Medium", 3: "Hard" };

const WEEK_MS = 7 * 86_400_000;
/** Haftalar pazartesi 00:00'da (Türkiye) başlar; epoch perşembe, UTC+3 */
const WEEK_SHIFT = 3 * 3_600_000 + 3 * 86_400_000;
export const weekNo = (now = Date.now()) => Math.floor((now + WEEK_SHIFT) / WEEK_MS);
/** Bu haftaki hakkın bittiği an */
export const weekEndsAt = (now = Date.now()) => (weekNo(now) + 1) * WEEK_MS - WEEK_SHIFT;
/** Geri sayım çubuğu hafta bitmeden ne kadar önce çıkar */
export const QUIZ_COUNTDOWN_MS = 10 * 60_000;

export type QuizSource = { title: string; url: string };

/** ready: oynanabilir · resume: yarım kaldı · done: bu hafta oynandı · soon: yeni soru bekleniyor */
export type QuizState = "ready" | "resume" | "done" | "soon";

export type QuizGameCard = {
  appId: number;
  name: string;
  header: string;
  /** Dikey poster (yoksa boş) */
  poster: string;
  /** Oyuncunun Steam'deki toplam saati (bilinmiyorsa 0) */
  hours: number;
  /** Son 2 haftada oynadı */
  recent: boolean;
  state: QuizState;
  /** Bu haftaki sonuç (state=done) */
  points: number;
  correct: number;
};

/** Keşfet'te ziyaretçiye gösterilen liste */
export type QuizFeatured = { total: number; games: QuizGameCard[] };

export type QuizMe = {
  points: number;
  played: number;
  perfect: number;
  games: QuizGameCard[];
};

/** Tarayıcıya giden soru: doğru cevap YOK */
export type QuizQuestionView = {
  index: number;
  text: string;
  options: string[];
  level: QuizLevel;
  points: number;
  /** Kalan süre (ms) */
  remainingMs: number;
};

export type QuizResult = {
  points: number;
  correct: number;
  total: number;
  perfect: boolean;
  /** Soru sırasıyla doğru / yanlış */
  marks: boolean[];
  sources: QuizSource[];
  /** Bu quizle kazanılan rozet kademeleri */
  gained: { id: string; t: number }[];
};

export type QuizProgress = {
  attemptId: string;
  appId: number;
  name: string;
  header: string;
  index: number;
  total: number;
  points: number;
  marks: boolean[];
  result: QuizResult | null;
};

export type QuizAnswerReply = {
  correct: boolean;
  timedOut: boolean;
  correctIndex: number;
  gained: number;
  source: QuizSource;
  progress: QuizProgress;
};

/** Yönetim: biten bir quiz (kim, hangi oyun, kaç puan) */
export type QuizScoreRow = {
  uid: string;
  name: string;
  photo: string | null;
  appId: number;
  game: string;
  points: number;
  correct: number;
  atMs: number;
};
