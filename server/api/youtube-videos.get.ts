type YtSearchItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    description?: string;
    publishedAt?: string;
    thumbnails?: {
      medium?: { url?: string };
      high?: { url?: string };
      maxres?: { url?: string };
    };
  };
};

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const q = getQuery(event);
  const channelId = String(
    q.channelId || config.youtube_channel_id || ""
  ).trim();
  const order =
    String(q.order || "viewCount") === "date" ? "date" : "viewCount";
  const maxResults = Math.min(
    12,
    Math.max(1, Number(q.maxResults) || 6)
  );

  if (!channelId || !apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YouTube config eksik",
      data: { message: "YOUTUBE_API_KEY / channelId gerekli." },
    });
  }

  try {
    const data = await $fetch<{ items?: YtSearchItem[] }>(
      "https://www.googleapis.com/youtube/v3/search",
      {
        params: {
          part: "snippet",
          channelId,
          order,
          type: "video",
          maxResults,
          key: apiKey,
        },
        timeout: 12_000,
      }
    );

    const videos = (data.items || [])
      .map((item) => {
        const id = String(item.id?.videoId || "").trim();
        if (!id) return null;
        const sn = item.snippet || {};
        const thumb =
          sn.thumbnails?.maxres?.url ||
          sn.thumbnails?.high?.url ||
          sn.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
        return {
          id,
          title: String(sn.title || "Video").trim(),
          description: String(sn.description || "").trim(),
          publishedAt: sn.publishedAt || null,
          thumb,
          url: `https://www.youtube.com/watch?v=${id}`,
        };
      })
      .filter(Boolean);

    return { success: true, videos };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 502,
      statusMessage: "YouTube videoları alınamadı",
      data: {
        message:
          error?.data?.error?.message ||
          error?.message ||
          "Trend videolar yüklenemedi.",
      },
    });
  }
});
