/** Quiz kartlarının ortak parçaları: kimlik denetimi, görseller ve yönetim tipleri */
import type { QuizLevel, QuizSource } from "~/utils/quiz/quiz";
import { quizBigPoster, quizKind, quizMediaById } from "~/utils/quiz/quizMedia";
import { extraMedia, knownMedia } from "./quizDiscover";
import { cacheGet, cacheSet } from "../../infra/cache";
import { fetchSteamArt, type SteamArt } from "../../integrations/steam/steamApi";

export type BankQuestion = {
  id: string;
  text: string;
  options: string[];
  /** Doğru şıkkın sırası */
  answer: number;
  level: QuizLevel;
  source: QuizSource;
  /** Sorunun dayandığı cümle (kaynaktan birebir) */
  quote: string;
  status: "pending" | "approved" | "rejected";
  atMs: number;
};

export type QuizIndexRow = {
  appId: number;
  name: string;
  header: string;
  /** Dikey poster (yoksa boş) */
  poster: string;
  /** Onaylı soru sayısı: kolay / orta / zor */
  approved: number[];
  pending: number;
  generatedAtMs: number;
  lastError: string;
  hidden: boolean;
  deleted: boolean;
};

const ART_TTL = 24 * 60 * 60;

export function parseAppId(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 2 ** 31) {
    throw createError({ statusCode: 400, statusMessage: "bad_app_id" });
  }
  return n;
}

/** Film ya da dizi numarası listede (ya da kendiliğinden eklenenlerde) yoksa quiz açılamaz */
export async function assertKnownMedia(appId: number) {
  if (quizKind(appId) !== "game" && !(await knownMedia(appId))) throw createError({ statusCode: 400, statusMessage: "bad_app_id" });
}

/** Yeni oyunların görsel adresi tahmin edilemez (içinde hash var) → Steam'den sorulur, 1 gün saklanır. Film ve dizininki listede hazırdır */
export async function steamArt(ids: number[]): Promise<Map<number, SteamArt>> {
  const appIds = ids.filter((id) => quizKind(id) === "game");
  const key = (id: number) => `quiz:art:v1:${id}`;
  const hits = await Promise.all(appIds.map((id) => cacheGet<SteamArt>(key(id))));
  const art = new Map<number, SteamArt>();
  const extra = ids.some((id) => quizKind(id) !== "game" && !quizMediaById(id)) ? await extraMedia() : null;
  for (const id of ids) {
    const poster = quizMediaById(id)?.poster || extra?.get(id)?.poster;
    if (poster) art.set(id, { header: quizBigPoster(poster), poster });
  }
  appIds.forEach((id, i) => hits[i] && art.set(id, hits[i]!));
  const missing = appIds.filter((id) => !art.has(id));
  if (!missing.length) return art;
  const found = await fetchSteamArt(missing);
  await Promise.all([...found].map(([id, a]) => cacheSet(key(id), a, ART_TTL)));
  for (const [id, a] of found) art.set(id, a);
  return art;
}
