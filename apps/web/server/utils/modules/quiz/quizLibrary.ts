/** Quiz kartlarına oyuncunun Steam kütüphanesini ekler ve sıralar */
import { newestFirst, type QuizGameCard } from "~/utils/quiz/quiz";
import { quizKind } from "~/utils/quiz/quizMedia";

type Owned = { appId: number; playtimeForeverMin: number; playtime2WeeksMin: number };
const MIN_HOURS = 1;

export async function ownedGames(steamId: string): Promise<Map<number, Owned>> {
  if (!/^\d{17}$/.test(steamId)) return new Map();
  const r = await $fetch<{ data?: { games?: Owned[] } }>("/api/steam/owned-games", {
    query: { steamId },
  }).catch(() => null);
  return new Map((r?.data?.games || []).map((g) => [Number(g.appId), g]));
}

export function playOf(o?: Owned): Pick<QuizGameCard, "hours" | "recent"> {
  const hours = Math.round((o?.playtimeForeverMin || 0) / 60);
  return { hours: hours >= MIN_HOURS ? hours : 0, recent: (o?.playtime2WeeksMin || 0) > 0 };
}

/**
 * Önce oyunlar (son oynadığı, sonra en çok oynadığı); özetteki davet ilk sıradakini gösterir.
 * Quizler sayfası kendi içinde en yeniye göre dizer.
 */
export function sortCards(games: QuizGameCard[]): QuizGameCard[] {
  const media = (g: QuizGameCard) => Number(quizKind(g.appId) !== "game");
  return games.sort((a, b) => media(a) - media(b) || Number(b.recent) - Number(a.recent) || b.hours - a.hours || newestFirst(a, b));
}
