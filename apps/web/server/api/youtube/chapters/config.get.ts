/** GET /api/youtube/chapters/config — bölüm otomasyonu ayarı + kanal durumu. Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { getUser } from "../../../utils/modules/users/privateFields";
import { getChapterConfig } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });

  const user = await getUser(uid);
  const channelId = String(user?.youtubeChannelId || "").trim();
  const config = await getChapterConfig(uid);
  return {
    config,
    channelId: channelId || null,
    linked: channelId.startsWith("UC"),
    hasToken: !!String(user?.youtubeRefreshToken || "").trim(),
  };
});
