import { geminiKey } from "../../utils/integrations/gemini/gemini";
import { searchSteamGames } from "../../utils/integrations/steam/steamApi";
import { adminGuide, adminGuides, adminPreview } from "../../utils/modules/guides/guideApi";
import { parseAppId, steamArt } from "../../utils/modules/quiz/quizCards";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { guideSuggestions } from "../../utils/modules/guides/guideSuggest";

/**
 * GET /api/admin/guides — rehberler + önerilen oyunlar (yalnızca site sahibi)
 *  ?appId= tek rehber (bölümleriyle) · ?preview=slug taslağın okuyucu görünümü · ?q= Steam araması
 */
export default defineEventHandler((event) =>
  quizHandler(
    event,
    async () => {
      const { appId, q, preview } = getQuery(event);
      if (appId) return { guide: await adminGuide(event, parseAppId(appId)) };
      if (preview) return { view: await adminPreview(event, String(preview).slice(0, 120)) };
      const term = String(q || "").trim().slice(0, 60);
      if (term) return { found: term.length < 2 ? [] : await searchSteamGames(term) };
      const guides = await adminGuides(event);
      const { recent, fresh } = await guideSuggestions(event, new Set(guides.map((g) => g.appId))).catch(() => ({ recent: [], fresh: [] }));
      const art = await steamArt([...guides, ...recent, ...fresh].map((g) => g.appId));
      return {
        configured: !!geminiKey(),
        guides: guides.map((g) => ({ ...g, poster: art.get(g.appId)?.poster || "", header: art.get(g.appId)?.header || g.header })),
        recent: recent.map((g) => ({ ...g, header: art.get(g.appId)?.header || g.header })),
        fresh: fresh.map((g) => ({ ...g, header: art.get(g.appId)?.header || g.header })),
      };
    },
    { owner: true }
  )
);
