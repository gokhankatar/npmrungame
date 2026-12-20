import { gameBannerArt } from "../../utils/modules/library/playerPlatform";
import { requireUser } from "../../utils/modules/auth/session";

/** GET /api/games/banner?name= — platform sayfası bannerı için oyunun geniş görseli */
export default defineEventHandler(async (event) => {
  await requireUser(event);
  const name = String(getQuery(event).name || "").slice(0, 200);
  setHeader(event, "Cache-Control", "private, max-age=3600");
  return { url: await gameBannerArt(name) };
});
