import { geminiKey } from "../../utils/integrations/gemini/gemini";
import { searchSteamGames } from "../../utils/integrations/steam/steamApi";
import { adminGuide, adminGuides, adminPreview, guidePlaylistOf } from "../../utils/modules/guides/guideApi";
import { parseAppId, steamArt } from "../../utils/modules/quiz/quizCards";
import { quizHandler } from "../../utils/modules/quiz/quizHttp";
import { guideSuggestions } from "../../utils/modules/guides/guideSuggest";
import { searchIgdbGuides } from "../../utils/modules/guides/guideIgdb";
import { guideIgdbId } from "../../../../../packages/shared/src/guide";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * GET /api/admin/guides — rehberler + önerilen oyunlar (yalnızca site sahibi)
 *  ?playlistOf=videoId videonun oynatma listesi · ?appId= tek rehber (bölümleriyle) · ?preview=slug taslağın okuyucu görünümü · ?q= Steam araması
 */
export default defineEventHandler((event) =>
  quizHandler(
    event,
    async () => {
      const { appId, q, preview, playlistOf, game } = getQuery(event);
      if (playlistOf) return { playlist: await guidePlaylistOf(event, String(playlistOf), String(game || "").slice(0, 120)) };
      if (appId) return { guide: await adminGuide(event, parseAppId(appId)) };
      if (preview) return { view: await adminPreview(event, String(preview).slice(0, 120)) };
      const term = String(q || "").trim().slice(0, 60);
      if (term) {
        if (term.length < 2) return { found: [] };
        // Steam önce; IGDB'den yalnızca Steam'de aynı adla çıkmayanlar (PlayStation, Nintendo…)
        const [steam, igdb] = await Promise.all([searchSteamGames(term).catch(() => []), searchIgdbGuides(term).catch(() => [])]);
        const seen = new Set(steam.map((g) => norm(g.name)));
        return { found: [...steam, ...igdb.filter((g) => !seen.has(norm(g.name)))] };
      }
      const guides = await adminGuides(event);
      const { recent, fresh } = await guideSuggestions(event, new Set(guides.map((g) => g.appId))).catch(() => ({ recent: [], fresh: [] }));
      const art = await steamArt([...guides, ...recent, ...fresh].map((g) => g.appId).filter((id) => !guideIgdbId(id)));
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
