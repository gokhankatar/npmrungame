import {
  throwYoutubeUpstreamError,
  ytCacheGet,
  ytCacheSet,
} from "../../utils/integrations/youtube/youtubeApi";

import { allowYtFresh, isYtChannelId, spendPublicYt } from "../../utils/integrations/youtube/youtubePublicGuard";

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const q = getQuery(event);
  const channelId = String(q.channelId || "").trim();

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

  const fresh = await allowYtFresh(q, channelId);
  const cacheKey = `yt:stats:${channelId}`;
  if (!fresh) {
    const hit = await ytCacheGet<{ success: true; data: unknown }>(cacheKey);
    if (hit) {
      setHeader(event, "X-Cache", "hit");
      return hit;
    }
  }

  await spendPublicYt(event, 1);
  try {
    const data = await $fetch<{
      items?: Array<{
        id?: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          description?: string;
          thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
        };
        statistics?: Record<string, string | boolean>;
      }>;
    }>("https://www.googleapis.com/youtube/v3/channels", {
      query: {
        part: "snippet,statistics",
        id: channelId,
        key: apiKey,
      },
      timeout: 12_000,
    });

    const item = data.items?.[0];
    if (!item) {
      return { success: true, data: null };
    }

    const payload = {
      success: true as const,
      data: {
        channelId: item.id,
        title: item.snippet?.title || null,
        customUrl: item.snippet?.customUrl || null,
        description: item.snippet?.description || null,
        thumb:
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          null,
        statistics: item.statistics || null,
        url: item.snippet?.customUrl
          ? `https://www.youtube.com/${item.snippet.customUrl}`
          : `https://www.youtube.com/channel/${item.id}`,
      },
    };
    await ytCacheSet(cacheKey, payload, 15 * 60 * 1000);
    setHeader(event, "X-Cache", fresh ? "bypass" : "miss");
    return payload;
  } catch (error: any) {
    throwYoutubeUpstreamError(
      error,
      "YouTube kanal istatistikleri alınamadı"
    );
  }
});
