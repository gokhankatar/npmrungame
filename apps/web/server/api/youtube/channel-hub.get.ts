import {
  fetchChannelHub,
  throwYoutubeUpstreamError,
} from "../../utils/integrations/youtube/youtubeApi";

/** Tek istek: kanal + insights + popüler/son videolar (search.list yok ≈ 3 kota). */
import { allowYtFresh, isYtChannelId } from "../../utils/integrations/youtube/youtubePublicGuard";

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const q = getQuery(event);
  const channelId = String(q.channelId || "").trim();
  const listSize = Math.min(12, Math.max(4, Number(q.maxResults) || 9));

  if (!apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YOUTUBE_API_KEY eksik",
    });
  }
  if (!isYtChannelId(channelId)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Geçersiz channelId",
    });
  }

  try {
    const data = await fetchChannelHub({
      event,
      apiKey,
      channelId,
      listSize,
      fresh: await allowYtFresh(q, channelId),
    });
    return { success: true, data };
  } catch (error: any) {
    if (error?.statusCode && error?.data?.code === "youtube_quota") {
      throw error;
    }
    if (error?.statusCode && error?.statusMessage) {
      throw error;
    }
    throwYoutubeUpstreamError(error, "YouTube kanal hub alınamadı");
  }
});
