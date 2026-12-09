type SearchItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    publishedAt?: string;
    thumbnails?: { medium?: { url?: string }; high?: { url?: string } };
  };
};

function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function ratio(a: number, b: number) {
  if (!b) return null;
  return a / b;
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const channelId = String(getQuery(event).channelId || "").trim();
  const recentMax = Math.min(12, Math.max(5, Number(getQuery(event).recent) || 10));

  if (!apiKey) {
    throw createError({ statusCode: 500, statusMessage: "YOUTUBE_API_KEY eksik" });
  }
  if (!channelId.startsWith("UC") || channelId.length < 10) {
    throw createError({ statusCode: 400, statusMessage: "Geçersiz channelId" });
  }

  try {
    const [channelRes, searchRes] = await Promise.all([
      $fetch<{
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            customUrl?: string;
            publishedAt?: string;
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
      }),
      $fetch<{ items?: SearchItem[] }>(
        "https://www.googleapis.com/youtube/v3/search",
        {
          query: {
            part: "snippet",
            channelId,
            order: "date",
            type: "video",
            maxResults: recentMax,
            key: apiKey,
          },
          timeout: 12_000,
        }
      ),
    ]);

    const ch = channelRes.items?.[0];
    if (!ch) {
      return { success: true, data: null };
    }

    const stats = ch.statistics || {};
    const subs = stats.hiddenSubscriberCount ? null : num(stats.subscriberCount);
    const views = num(stats.viewCount);
    const videos = num(stats.videoCount);

    const videoIds = (searchRes.items || [])
      .map((i) => String(i.id?.videoId || "").trim())
      .filter(Boolean);

    let recentVideos: Array<{
      id: string;
      title: string;
      thumb: string;
      url: string;
      publishedAt: string | null;
      viewCount: number;
      likeCount: number | null;
      commentCount: number | null;
    }> = [];

    if (videoIds.length) {
      const vRes = await $fetch<{
        items?: Array<{
          id?: string;
          snippet?: {
            title?: string;
            publishedAt?: string;
            thumbnails?: { medium?: { url?: string }; high?: { url?: string } };
          };
          statistics?: {
            viewCount?: string;
            likeCount?: string;
            commentCount?: string;
          };
        }>;
      }>("https://www.googleapis.com/youtube/v3/videos", {
        query: {
          part: "snippet,statistics",
          id: videoIds.join(","),
          key: apiKey,
        },
        timeout: 12_000,
      });

      recentVideos = (vRes.items || []).map((v) => {
        const id = String(v.id || "");
        return {
          id,
          title: String(v.snippet?.title || "Video"),
          thumb:
            v.snippet?.thumbnails?.high?.url ||
            v.snippet?.thumbnails?.medium?.url ||
            `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${id}`,
          publishedAt: v.snippet?.publishedAt || null,
          viewCount: num(v.statistics?.viewCount),
          likeCount: v.statistics?.likeCount
            ? num(v.statistics.likeCount)
            : null,
          commentCount: v.statistics?.commentCount
            ? num(v.statistics.commentCount)
            : null,
        };
      });
    }

    const recentViewsSum = recentVideos.reduce((a, v) => a + v.viewCount, 0);
    const recentAvgViews = recentVideos.length
      ? recentViewsSum / recentVideos.length
      : null;

    const channelAgeDays = (() => {
      const raw = ch.snippet?.publishedAt;
      if (!raw) return null;
      const t = Date.parse(raw);
      if (!Number.isFinite(t)) return null;
      return Math.max(1, Math.round((Date.now() - t) / 86_400_000));
    })();

    return {
      success: true,
      data: {
        channelId: ch.id,
        title: ch.snippet?.title || null,
        customUrl: ch.snippet?.customUrl || null,
        thumb:
          ch.snippet?.thumbnails?.high?.url ||
          ch.snippet?.thumbnails?.medium?.url ||
          null,
        publishedAt: ch.snippet?.publishedAt || null,
        channelAgeDays,
        statistics: {
          subscriberCount: subs,
          hiddenSubscriberCount: Boolean(stats.hiddenSubscriberCount),
          viewCount: views,
          videoCount: videos,
        },
        ratios: {
          viewsPerSubscriber: ratio(views, subs || 0),
          viewsPerVideo: ratio(views, videos),
          subscribersPerVideo: ratio(subs || 0, videos),
          viewsPerDay:
            channelAgeDays != null ? ratio(views, channelAgeDays) : null,
          subscribersPerDay:
            channelAgeDays != null && subs != null
              ? ratio(subs, channelAgeDays)
              : null,
          recentAvgViews,
          recentViewsShare:
            views > 0 && recentVideos.length
              ? (recentViewsSum / views) * 100
              : null,
        },
        recentVideos,
      },
    };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 502,
      statusMessage: "YouTube kanal insights alınamadı",
      data: {
        message: error?.data?.error?.message || error?.message,
      },
    });
  }
});
