import { platinumBoard } from "../../utils/modules/discover/platinumBoard";

/** GET /api/discover/platinum-board → { rows: PlatinumBoardRow[] } (tüm zamanlar, en çok platinden aza) */
export default defineEventHandler(async (event) => {
  const rows = await platinumBoard();
  setHeader(event, "Cache-Control", "public, max-age=300");
  return { rows };
});
