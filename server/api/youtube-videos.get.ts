import {
  fetchChannelHub,
  throwYoutubeUpstreamError,
  ytCacheGet,
  ytCacheSet,
} from "../utils/youtubeApi";

/** search.list kullanmaz — hub uploads playlist üzerinden (düşük kota). */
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
  const fresh =
    q.fresh === "1" || q.fresh === "true" || q.fresh === true;

  if (!channelId || !apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YouTube config eksik",
      data: { message: "YOUTUBE_API_KEY / channelId gerekli." },
    });
  }

  const thinKey = `yt:videos:${channelId}:${order}:${maxResults}`;
  if (!fresh) {
    const hit = await ytCacheGet<{ success: true; videos: unknown[] }>(
      thinKey
    );
    if (hit) {
      setHeader(event, "X-Cache", "hit");
      return hit;
    }
  }

  try {
    const hub = await fetchChannelHub({
      apiKey,
      channelId,
      listSize: maxResults,
      fresh: Boolean(fresh),
    });
    const videos = (
      order === "date" ? hub.recentVideos : hub.popularVideos
    ).map((v) => ({
      id: v.id,
      title: v.title,
      description: "",
      publishedAt: v.publishedAt,
      thumb: v.thumb,
      url: v.url,
    }));
    const payload = { success: true as const, videos };
    await ytCacheSet(thinKey, payload);
    setHeader(event, "X-Cache", fresh ? "bypass" : "miss");
    return payload;
  } catch (error: any) {
    if (error?.statusCode && error?.data) throw error;
    throwYoutubeUpstreamError(error, "YouTube videoları alınamadı");
  }
});