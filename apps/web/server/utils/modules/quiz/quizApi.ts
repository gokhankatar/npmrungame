/**
 * Quiz uçları: kurallar ve veri apps/api'de. Burada sitenin bildiği parçalar eklenir:
 * Steam saatleri, kapak görselleri, rozetler, sıralama işareti, oyuncu adları.
 */
import type { H3Event } from "h3";
import {
  type QuizAnswerReply,
  type QuizGameCard,
  type QuizMe,
  type QuizProgress,
  type QuizQuestionView,
  type QuizScoreRow,
  weekNo,
} from "~/utils/quiz/quiz";
import { apiFetch } from "../../integrations/api/apiClient";
import { cacheDel, cacheDelPrefix, cacheGet, cacheSet } from "../../infra/cache";
import { docCommit, docGet } from "../../infra/docStore";
import { computeBadgesForUser, quizInvitePath } from "../badges/badgeCron";
import { rankDirtyOp } from "../ranking/rankDirty";
import { type BankQuestion, type QuizIndexRow, steamArt } from "./quizCards";
import type { QuizTarget } from "./quizTargets";
import { ownedGames, playOf, sortCards } from "./quizLibrary";

const ME_TTL = 5 * 60;
const ME_PREFIX = "quiz:me:v3:";
/** Hafta anahtarda: pazartesi 00:00'da eski liste gösterilmesin */
const meKey = (uid: string) => `${ME_PREFIX}${weekNo()}:${uid}`;
/** Quiz listesi değişti (onay, gizleme, silme): herkes yeni listeyi görsün */
export const clearQuizLists = () => cacheDelPrefix(ME_PREFIX);

type QuizGenerateResult = { ok: boolean; skipped?: string; game?: string; asked?: number; added?: number; error?: string };

async function withArt<T extends { appId: number; header: string }>(rows: T[]): Promise<(T & { poster: string })[]> {
  const art = await steamArt(rows.map((r) => r.appId));
  return rows.map((r) => ({ ...r, header: art.get(r.appId)?.header || r.header, poster: art.get(r.appId)?.poster || "" }));
}

export async function apiQuizMe(event: H3Event, uid: string): Promise<QuizMe> {
  const hit = await cacheGet<QuizMe>(meKey(uid));
  if (hit) return hit;
  const [me, user] = await Promise.all([
    apiFetch<QuizMe>("/quiz/me", { event }),
    docGet(`registered_users/${uid}`).catch(() => null),
  ]);
  const [cards, owned] = await Promise.all([withArt(me.games), ownedGames(String(user?.steamId || "").trim())]);
  const full: QuizMe = { ...me, games: sortCards(cards.map((g) => ({ ...g, ...playOf(owned.get(g.appId)) }))) };
  await cacheSet(meKey(uid), full, ME_TTL);
  return full;
}

const withHeader = async <T extends QuizProgress>(p: T): Promise<T> => ({ ...p, header: (await withArt([p]))[0]!.header });

export async function apiStart(event: H3Event, uid: string, body: { appId: number; level: number }): Promise<QuizProgress> {
  const p = await apiFetch<QuizProgress>("/quiz/start", { event, method: "POST", body });
  await cacheDel(meKey(uid));
  return withHeader(p);
}

export const apiNext = (event: H3Event, attemptId: string) =>
  apiFetch<QuizQuestionView>("/quiz/next", { event, method: "POST", body: { attemptId } });

export async function apiAnswer(
  event: H3Event,
  uid: string,
  body: { attemptId: string; index: number; choice: number | null }
): Promise<QuizAnswerReply> {
  const r = await apiFetch<QuizAnswerReply>("/quiz/answer", { event, method: "POST", body });
  if (r.progress.result) r.progress.result.gained = await afterFinish(uid);
  return { ...r, progress: await withHeader(r.progress) };
}

/** Puan api'de yazıldı. Buradaki adımlar başarısız olsa da kaybolmaz: rozet ve sıralama kendi turunda yeniden hesaplanır */
async function afterFinish(uid: string) {
  await cacheDel(meKey(uid));
  // Sıralama puanı bir sonraki turda (en geç 15 dk); "hiç quiz çözdün mü?" daveti kalkar
  await docCommit([rankDirtyOp(uid, "quiz"), { type: "delete", path: quizInvitePath(uid) }]).catch((e) =>
    console.error("[quiz] after finish failed:", String(e?.message || e).slice(0, 120))
  );
  const badges = await computeBadgesForUser(uid, { force: true }).catch(() => null);
  return (badges?.gained || []).filter((g) => g.id.startsWith("quiz_"));
}

/** Herkese açık kart listesi, en yeni önce */
export async function apiPlayable(pick: (all: QuizGameCard[]) => QuizGameCard[]) {
  const all = await apiFetch<QuizGameCard[]>("/quiz/playable");
  return { total: all.length, games: await withArt(pick(all)) };
}

// ---------------------------------------------------------------- yönetim

type AdminGame = Omit<QuizIndexRow, "poster" | "deleted">;
const gamePath = (appId: number) => `/admin/quiz/games/${appId}`;

export async function apiAdminGames(event: H3Event): Promise<QuizIndexRow[]> {
  return withArt((await apiFetch<AdminGame[]>("/admin/quiz/games", { event })).map((g) => ({ ...g, deleted: false })));
}

export const apiQuestions = (event: H3Event, appId: number) => apiFetch<BankQuestion[]>(`${gamePath(appId)}/questions`, { event });

export const apiReview = (event: H3Event, appId: number, status: "approved" | "rejected", ids: "pending" | string[]) =>
  apiFetch<BankQuestion[]>(`${gamePath(appId)}/questions`, { event, method: "PATCH", body: { status, ids } });

export const apiSetHidden = (event: H3Event, appId: number, hidden: boolean) =>
  apiFetch<void>(gamePath(appId), { event, method: "PATCH", body: { hidden } });

export const apiRemove = (event: H3Event, appId: number) => apiFetch<void>(gamePath(appId), { event, method: "DELETE" });

export const apiGenerate = (event: H3Event, t: QuizTarget) =>
  apiFetch<QuizGenerateResult>(`${gamePath(t.appId)}/generate`, { event, method: "POST", body: { name: t.name, header: t.header }, timeout: 85_000 });

export const apiGenerateRound = (targets: QuizTarget[]) =>
  apiFetch<{ ok: boolean; queued: boolean }>("/internal/quiz/generate", { method: "POST", body: { targets } });

/** 24 saatten uzun onay bekleyen soruları otomatik yayınlar; onaylanan sayıyı döndürür */
export const apiAutoApproveStale = () =>
  apiFetch<{ approved: number }>("/internal/quiz/auto-approve", { method: "POST" });

/** Ad ve fotoğraf profilden gelir */
export async function apiResults(event: H3Event): Promise<QuizScoreRow[]> {
  const rows = await apiFetch<QuizScoreRow[]>("/admin/quiz/results", { event });
  const uids = [...new Set(rows.map((r) => r.uid))];
  const users = new Map(await Promise.all(uids.map(async (uid) => [uid, await docGet(`registered_users/${uid}`).catch(() => null)] as const)));
  return rows.map((r) => {
    const u = users.get(r.uid);
    const full = [u?.firstName, u?.lastName].filter(Boolean).join(" ").trim();
    return {
      ...r,
      game: r.game,
      name: full || String(u?.displayName || u?.username || "").trim() || "Oyuncu",
      photo: String(u?.avatarUrl || u?.photoURL || "") || null,
    };
  });
}

