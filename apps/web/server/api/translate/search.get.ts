/** GET /api/translate/search?q= → oylamada seçilebilecek bilgisayar oyunları (IGDB) */
import { clientIp } from "../../utils/infra/ipCountry";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { searchVoteGames } from "../../utils/modules/translate/votes";

export default defineEventHandler((event) => {
  rateLimit(`translate-search:${clientIp(event)}`, 40, 60_000);
  return searchVoteGames(String(getQuery(event).q || ""));
});
