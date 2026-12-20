import { parseAppId, readBank, readIndex, steamArt } from "../../utils/modules/quiz/quizBank";
import { apiAdminGames, apiQuestions } from "../../utils/modules/quiz/quizApi";
import { quizOnApi } from "../../utils/modules/quiz/quizMode";
import { geminiKey, quizTargets } from "../../utils/modules/quiz/quizGenerate";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { searchSteamGames } from "../../utils/integrations/steam/steamApi";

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
      if (appId) {
        const id = parseAppId(appId);
        return { questions: quizOnApi() ? await apiQuestions(event, id) : (await readBank(id, undefined, true))?.questions || [] };
      }
      const term = String(q || "").trim().slice(0, 60);
      if (term) return { found: term.length < 2 ? [] : await searchSteamGames(term) };
      // Site sahibi her zaman güncel listeyi görür (sunucu dışında üretilen sorular önbelleği silemez)
      const [targets, index] = await Promise.all([quizTargets().catch(() => []), quizOnApi() ? apiAdminGames(event) : readIndex(undefined, true)]);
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
