/**
 * Quiz soru bankası: quiz_games/{appId} (oyun başına TEK belge, tüm sorular içinde).
 * Okuma Redis'ten yapılır; Firestore'a yalnızca önbellek boşken gidilir.
 * Bu koleksiyonlara istemci erişemez (firestore.rules'ta tanımlı değiller → kapalı).
 */
import { openLevels, QUIZ_LEVELS, type QuizLevel, type QuizSource } from "~/utils/quiz/quiz";
import { quizBigPoster, quizKind, quizMediaById } from "~/utils/quiz/quizMedia";
import { cacheDel, cacheGet, cacheSet, cached } from "../../infra/cache";
import {
  adminConfig,
  type AdminConfig,
  FirestoreError,
  fsCommit,
  fsGetMeta,
  fsList,
} from "../../infra/firestoreAdmin";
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

export type QuizBank = {
  appId: number;
  name: string;
  header: string;
  questions: BankQuestion[];
  generatedAtMs: number;
  /** Site sahibi gizledi: sorular durur, kart görünmez */
  hidden: boolean;
  /** Site sahibi sildi: sorular gitti; kayıt, otomatik üretim geri getirmesin diye durur */
  deleted: boolean;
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

const COLL = "quiz_games";
const INDEX_KEY = "quiz:index:v3";
const bankKey = (appId: number) => `quiz:bank:v3:${appId}`;
const INDEX_TTL = 30 * 60;
const BANK_TTL = 24 * 60 * 60;

export function parseAppId(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0 || n > 2 ** 31) {
    throw createError({ statusCode: 400, statusMessage: "bad_app_id" });
  }
  return n;
}

function toBank(appId: number, d: Record<string, any>): QuizBank {
  return {
    appId,
    name: String(d.name || ""),
    header: String(d.header || ""),
    questions: Array.isArray(d.questions) ? (d.questions as BankQuestion[]) : [],
    generatedAtMs: Number(d.generatedAtMs) || 0,
    hidden: d.hidden === true,
    deleted: d.deleted === true,
  };
}

/** Film ya da dizi numarası listede yoksa quiz açılamaz */
export function assertKnownMedia(appId: number) {
  if (quizKind(appId) !== "game" && !quizMediaById(appId)) throw createError({ statusCode: 400, statusMessage: "bad_app_id" });
}

/** Yeni oyunların görsel adresi tahmin edilemez (içinde hash var) → Steam'den sorulur, 1 gün saklanır. Film ve dizininki listede hazırdır */
export async function steamArt(ids: number[]): Promise<Map<number, SteamArt>> {
  const appIds = ids.filter((id) => quizKind(id) === "game");
  const key = (id: number) => `quiz:art:v1:${id}`;
  const hits = await Promise.all(appIds.map((id) => cacheGet<SteamArt>(key(id))));
  const art = new Map<number, SteamArt>();
  for (const id of ids) {
    const poster = quizMediaById(id)?.poster;
    if (poster) art.set(id, { header: quizBigPoster(poster), poster });
  }
  appIds.forEach((id, i) => hits[i] && art.set(id, hits[i]!));
  const missing = appIds.filter((id) => !art.has(id));
  if (!missing.length) return art;
  const found = await fetchSteamArt(missing);
  await Promise.all([...found].map(([id, a]) => cacheSet(key(id), a, BANK_TTL)));
  for (const [id, a] of found) art.set(id, a);
  return art;
}

export async function readIndex(cfg = adminConfig(), fresh = false): Promise<QuizIndexRow[]> {
  const { data } = await cached(
    INDEX_KEY,
    INDEX_TTL,
    async () => {
      const rows = await fsList(
        COLL,
        ["name", "header", "approved", "pending", "generatedAtMs", "lastError", "hidden", "deleted"],
        cfg
      );
      const list = rows.map(({ id, data: d }) => ({
        appId: Number(id),
        name: String(d.name || ""),
        header: String(d.header || ""),
        approved: QUIZ_LEVELS.map((_, i) => Number(d.approved?.[i]) || 0),
        pending: Number(d.pending) || 0,
        generatedAtMs: Number(d.generatedAtMs) || 0,
        lastError: String(d.lastError || ""),
        hidden: d.hidden === true,
        deleted: d.deleted === true,
      }));
      const art = await steamArt(list.map((g) => g.appId));
      return list.map((g) => ({
        ...g,
        header: art.get(g.appId)?.header || g.header,
        poster: art.get(g.appId)?.poster || "",
      }));
    },
    { fresh }
  );
  return data;
}

export const isPlayable = (r: QuizIndexRow) =>
  !r.hidden &&
  !r.deleted &&
  openLevels(r.approved).length > 0;

export async function readBank(appId: number, cfg = adminConfig(), fresh = false): Promise<QuizBank | null> {
  const { data } = await cached(bankKey(appId), BANK_TTL, async () => {
    const m = await fsGetMeta(`${COLL}/${appId}`, cfg);
    // null önbelleğe "yok" olarak yazılamaz (cacheGet null = kayıt yok) → boş banka
    const bank = toBank(appId, m?.data || {});
    if (!bank.name) return bank;
    return { ...bank, header: (await steamArt([appId])).get(appId)?.header || bank.header };
  }, { fresh });
  return data.name ? data : null;
}

/** Çakışmada (başka istek aynı anda yazdı) yeniden dener */
export const isConflict = (e: unknown) =>
  e instanceof FirestoreError && (e.status === 400 || e.status === 409);

/** Bankayı oku → değiştir → yaz (iyimser kilit). change null dönerse yazılmaz. */
export async function updateBank(
  appId: number,
  change: (b: QuizBank) => (QuizBank & { lastError?: string }) | null,
  cfg: AdminConfig = adminConfig()
): Promise<QuizBank | null> {
  for (let attempt = 0; ; attempt++) {
    const m = await fsGetMeta(`${COLL}/${appId}`, cfg);
    const next = change(toBank(appId, m?.data || {}));
    if (!next) return null;
    const approved = QUIZ_LEVELS.map(
      (l) => next.questions.filter((q) => q.status === "approved" && q.level === l).length
    );
    try {
      await fsCommit(
        [
          {
            type: "set",
            path: `${COLL}/${appId}`,
            data: {
              name: next.name,
              header: next.header,
              questions: next.questions,
              generatedAtMs: next.generatedAtMs,
              approved,
              pending: next.questions.filter((q) => q.status === "pending").length,
              lastError: next.lastError || "",
              hidden: next.hidden,
              deleted: next.deleted,
            },
            ...(m ? { ifUpdateTime: m.updateTime } : { mustNotExist: true }),
          },
        ],
        cfg
      );
    } catch (e) {
      if (isConflict(e) && attempt < 3) continue;
      throw e;
    }
    await Promise.all([cacheDel(INDEX_KEY), cacheDel(bankKey(appId))]);
    return next;
  }
}
