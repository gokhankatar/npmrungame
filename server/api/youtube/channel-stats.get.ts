export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const channelId = String(getQuery(event).channelId || "").trim();

  if (!apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YOUTUBE_API_KEY eksik",
    });
  }
  if (!channelId.startsWith("UC") || channelId.length < 10) {
    throw createError({
      statusCode: 400,
      statusMessage: "Geçersiz channelId",
    });
  }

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
      params: {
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

    return {
      success: true,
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
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 502,
      statusMessage: "YouTube kanal istatistikleri alınamadı",
      data: {
        message: error?.data?.error?.message || error?.message,
      },
    });
  }
});
