/** GET /api/translate/votes → hangi oyunun çevirisi kaç kişi tarafından isteniyor (herkese açık, yalnızca sayılar) */
import { voteBoard } from "../../utils/modules/translate/votes";

export default defineEventHandler((event) => {
  setHeader(event, "Cache-Control", "private, no-store");
  return voteBoard(event);
});
