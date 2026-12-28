import {
  fetchChannelHub,
  throwYoutubeUpstreamError,
} from "../../utils/integrations/youtube/youtubeApi";

import { allowYtFresh, isYtChannelId } from "../../utils/integrations/youtube/youtubePublicGuard";

/** search.list yok — channel-hub ile aynı düşük kota yolu. */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const q = getQuery(event);
  const channelId = String(q.channelId || "").trim();
  const recentMax = Math.min(12, Math.max(5, Number(q.recent) || 10));

  if (!apiKey) {
    throw createError({ statusCode: 500, statusMessage: "YOUTUBE_API_KEY eksik" });
  }
  if (!isYtChannelId(channelId)) {
    throw createError({ statusCode: 400, statusMessage: "Geçersiz channelId" });
  }

  try {
    const hub = await fetchChannelHub({
      event,
      apiKey,
      channelId,
      listSize: recentMax,
      fresh: await allowYtFresh(q, channelId),
    });
    return {
      success: true,
      data: {
        channelId: hub.channel.channelId,
        title: hub.channel.title,
        customUrl: hub.channel.customUrl,
        thumb: hub.channel.thumb,
        publishedAt: null,
        channelAgeDays: hub.insights.channelAgeDays,
        statistics: hub.insights.statistics,
        ratios: hub.insights.ratios,
        recentVideos: hub.insights.recentVideos,
      },
    };
  } catch (error: any) {
    if (error?.statusCode && error?.data) throw error;
    throwYoutubeUpstreamError(error, "YouTube kanal insights alınamadı");
  }
});