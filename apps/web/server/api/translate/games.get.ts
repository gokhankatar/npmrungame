/** GET /api/translate/games → Türkçesi hazır oyunlar ve üyenin durumu */
import { translateAccess, translateGames, translateUser } from "../../utils/modules/translate/translate";

export default defineEventHandler(async (event) => {
  const uid = await translateUser(event);
  const [games, me] = await Promise.all([translateGames(uid), translateAccess(uid)]);
  return { games, me };
});
