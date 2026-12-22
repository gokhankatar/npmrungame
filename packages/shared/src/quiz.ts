/** Oyun quizi — sunucu ve arayüzün ortak kuralları. Akış: docs/quiz.md */

export type QuizLevel = 1 | 2 | 3;

export const QUIZ_LEVELS: QuizLevel[] = [1, 2, 3];
export const QUIZ_LENGTH = 8;
/** Oyuncunun seçtiği zorlukta her doğru cevabın puanı. Kartta yazan puan (quizMax) ancak hatasız alınır */
export const QUIZ_POINTS: Record<QuizLevel, number> = { 1: 10, 2: 15, 3: 20 };
export const quizMax = (level: QuizLevel) => QUIZ_POINTS[level] * QUIZ_LENGTH;
/** Zorluk seçimi gelmeden önceki denemeler 120 puanlıktı = orta */
export const asLevel = (v: unknown): QuizLevel => (QUIZ_LEVELS.includes(Number(v) as QuizLevel) ? (Number(v) as QuizLevel) : 2);

/** Seçilen zorlukta kendi seviyesinden en az bu kadar soru olmalı */
const LEVEL_MIN = 2;
/**
 * Eldeki soru sayılarından (kolay / orta / zor) seçilen zorluğun 8 sorusu; yetmiyorsa null.
 * Kolay ve zor kendi seviyesinden başlar, eksiği en yakın seviye tamamlar; orta karışıktır.
 */
export function quizMix(have: number[], level: QuizLevel): number[] | null {
  if ((have[level - 1] || 0) < LEVEL_MIN) return null;
  const out = [0, 0, 0];
  const take = (l: QuizLevel, max: number) => {
    const left = QUIZ_LENGTH - out.reduce((x, y) => x + y, 0);
    out[l - 1]! += Math.max(0, Math.min(max, left, (have[l - 1] || 0) - out[l - 1]!));
  };
  if (level === 2) {
    take(2, 4);
    take(1, 2);
    take(3, 2);
  }
  const order: Record<QuizLevel, QuizLevel[]> = { 1: [1, 2, 3], 2: [2, 1, 3], 3: [3, 2, 1] };
  for (const l of order[level]) take(l, QUIZ_LENGTH);
  return out.reduce((x, y) => x + y, 0) === QUIZ_LENGTH ? out : null;
}
export const openLevels = (have: number[]) => QUIZ_LEVELS.filter((l) => quizMix(have, l));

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

/** ready: oynanabilir (bu hafta bitirdiyse bir üst zorluk) · resume: yarım kaldı · done: bu hafta kapandı · soon: yeni soru bekleniyor */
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
  /** Sorularının son üretildiği an (ms); en yeni quiz listede önce gelir */
  at?: number;
  state: QuizState;
  /** Çözebileceği zorluklar (yeterli, görmediği soru olanlar) */
  open: QuizLevel[];
  /** Bu hafta seçtiği zorluk (state=done / resume) */
  level: QuizLevel;
  /** Bu hafta bitirdiği en yüksek zorluk (0: bitirmedi). Üstündeki zorluklar açık kalır */
  cleared: QuizLevel | 0;
  /** Bu hafta bitirdiği son quizin sonucu (cleared > 0) */
  points: number;
  correct: number;
};

/** Kartta geçerli zorluk: başladıysa onunki, yoksa tercih edilen (açık değilse ilk açık olan) */
export const cardLevel = (g: Pick<QuizGameCard, "state" | "level"> & { open: readonly QuizLevel[] }, wanted: QuizLevel): QuizLevel =>
  g.state === "done" || g.state === "resume" ? g.level : g.open.includes(wanted) ? wanted : g.open[0] || wanted;

/** Keşfet'te ziyaretçiye gösterilen liste */
export type QuizFeatured = { total: number; games: QuizGameCard[] };

/** En son üretilen önce */
export const newestFirst = (a: { at?: number }, b: { at?: number }) => (b.at || 0) - (a.at || 0);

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
  level: QuizLevel;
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
  level: QuizLevel;
  points: number;
  correct: number;
  atMs: number;
};
