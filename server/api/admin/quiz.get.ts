import { parseAppId, readBank, readIndex, steamArt } from "../../utils/quizBank";
import { geminiKey, quizTargets } from "../../utils/quizGenerate";
import { quizHandler } from "../../utils/quizHttp";
import { searchSteamGames } from "../../utils/steamApi";

const SUGGESTED = 12;

/**
 * GET /api/admin/quiz — quizler + önerilen oyunlar (yalnızca site sahibi)
 *  ?appId= o oyunun soruları · ?q= Steam'de oyun araması
 */
export default defineEventHandler((event) =>
  quizHandler(
    event,
    async () => {
      const { appId, q } = getQuery(event);
      if (appId) return { questions: (await readBank(parseAppId(appId)))?.questions || [] };
      const term = String(q || "").trim().slice(0, 60);
      if (term) return { found: term.length < 2 ? [] : await searchSteamGames(term) };
      const [targets, index] = await Promise.all([quizTargets().catch(() => []), readIndex()]);
      const games = index.filter((r) => !r.deleted);
      const known = new Set(games.map((r) => r.appId));
      const suggested = targets.filter((t) => !known.has(t.appId)).slice(0, SUGGESTED);
      const art = await steamArt(suggested.map((t) => t.appId));
      return {
        configured: !!geminiKey(),
        games,
        suggested: suggested.map((t) => ({ ...t, ...art.get(t.appId) })),
      };
    },
    { owner: true }
  )
);
