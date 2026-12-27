/** GET /api/youtube/chapters/config — bölüm otomasyonu ayarı + kanal durumu. Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { getUser } from "../../../utils/modules/users/privateFields";
import { getChapterConfig } from "../../../utils/modules/youtube-chapters/engine";
import { asrQuotaMe } from "../../../utils/modules/youtube-chapters/asrQuota";
import { ytQuotaStatus } from "../../../utils/modules/youtube-chapters/ytUnits";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });

  const user = await getUser(uid);
  const channelId = String(user?.youtubeChannelId || "").trim();
  const [config, quota, ytUnits] = await Promise.all([getChapterConfig(uid), asrQuotaMe(uid), ytQuotaStatus()]);
  return {
    config,
    channelId: channelId || null,
    linked: channelId.startsWith("UC"),
    hasToken: !!String(user?.youtubeRefreshToken || "").trim(),
    quota,
    ytUnits,
  };
});
