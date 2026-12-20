import {
  getYoutubeOAuthConfig,
  refreshYoutubeAccessToken,
} from "../../utils/integrations/youtube/youtubeOAuth";

type SubItem = {
  snippet?: {
    title?: string;
    resourceId?: { channelId?: string };
    thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
  };
};

type ChannelItem = {
  id?: string;
  snippet?: {
    title?: string;
    customUrl?: string;
    thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
  };
  statistics?: {
    subscriberCount?: string;
    viewCount?: string;
    videoCount?: string;
    hiddenSubscriberCount?: boolean;
  };
  contentDetails?: {
    relatedPlaylists?: { uploads?: string };
  };
};

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]!);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );
  return out;
}

async function resolveAccessToken(opts: {
  accessToken: string;
  refreshToken?: string | null;
}) {
  const { clientId, clientSecret } = getYoutubeOAuthConfig();
  let accessToken = opts.accessToken;
  let refreshed: { accessToken: string; expiresAt: number } | null = null;

  // Probe with a tiny call; refresh on 401
  const probe = async (token: string) => {
    await $fetch("https://www.googleapis.com/youtube/v3/channels", {
      query: { part: "id", mine: "true" },
      headers: { Authorization: `Bearer ${token}` },
      timeout: 10_000,
    });
  };

  try {
    await probe(accessToken);
  } catch (e: any) {
    const status = e?.statusCode || e?.response?.status;
    if (status !== 401 || !opts.refreshToken || !clientId || !clientSecret) {
      throw e;
    }
    const tok = await refreshYoutubeAccessToken({
      refreshToken: opts.refreshToken,
      clientId,
      clientSecret,
    });
    accessToken = tok.access_token;
    refreshed = {
      accessToken,
      expiresAt: Date.now() + (tok.expires_in || 3600) * 1000,
    };
  }

  return { accessToken, refreshed };
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    max?: number;
  }>(event);

  const accessTokenIn = String(body?.accessToken || "").trim();
  const refreshToken = body?.refreshToken
    ? String(body.refreshToken).trim()
    : null;
  const max = Math.min(50, Math.max(8, Number(body?.max) || 36));

  if (!accessTokenIn) {
    throw createError({
      statusCode: 400,
      statusMessage: "accessToken gerekli",
    });
  }

  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  if (!apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YOUTUBE_API_KEY eksik",
    });
  }

  try {
    const { accessToken, refreshed } = await resolveAccessToken({
      accessToken: accessTokenIn,
      refreshToken,
    });

    const subsRes = await $fetch<{ items?: SubItem[]; nextPageToken?: string }>(
      "https://www.googleapis.com/youtube/v3/subscriptions",
      {
        query: {
          part: "snippet",
          mine: "true",
          maxResults: Math.min(50, max),
          order: "unread",
        },
        headers: { Authorization: `Bearer ${accessToken}` },
        timeout: 15_000,
      }
    );

    const channelIds = [
      ...new Set(
        (subsRes.items || [])
          .map((s) => String(s.snippet?.resourceId?.channelId || "").trim())
          .filter((id) => id.startsWith("UC"))
      ),
    ].slice(0, max);

    if (!channelIds.length) {
      return {
        success: true,
        data: { items: [], liveCount: 0 },
        refreshedToken: refreshed,
      };
    }

    const channelMap = new Map<string, ChannelItem>();
    for (let i = 0; i < channelIds.length; i += 50) {
      const chunk = channelIds.slice(i, i + 50);
      const chRes = await $fetch<{ items?: ChannelItem[] }>(
        "https://www.googleapis.com/youtube/v3/channels",
        {
          query: {
            part: "snippet,statistics,contentDetails",
            id: chunk.join(","),
            key: apiKey,
          },
          timeout: 15_000,
        }
      );
      for (const item of chRes.items || []) {
        if (item.id) channelMap.set(item.id, item);
      }
    }

    type Latest = {
      id: string;
      title: string;
      thumb: string;
      url: string;
      publishedAt: string | null;
    } | null;

    type Live = {
      videoId: string;
      title: string;
      thumb: string;
      url: string;
    } | null;

    const latestByChannel = new Map<string, Latest>();
    const liveByChannel = new Map<string, Live>();

    // Son videolar: playlistItems ~1 quota / kanal
    await mapPool(channelIds, 8, async (cid) => {
      const uploads = channelMap.get(cid)?.contentDetails?.relatedPlaylists
        ?.uploads;
      if (!uploads) return false;
      try {
        const pl = await $fetch<{
          items?: Array<{
            snippet?: {
              title?: string;
              publishedAt?: string;
              resourceId?: { videoId?: string };
              thumbnails?: {
                medium?: { url?: string };
                high?: { url?: string };
              };
            };
          }>;
        }>("https://www.googleapis.com/youtube/v3/playlistItems", {
          query: {
            part: "snippet",
            playlistId: uploads,
            maxResults: 1,
            key: apiKey,
          },
          timeout: 10_000,
        });
        const sn = pl.items?.[0]?.snippet;
        const vid = String(sn?.resourceId?.videoId || "").trim();
        if (vid) {
          latestByChannel.set(cid, {
            id: vid,
            title: String(sn?.title || "Video").trim(),
            thumb:
              sn?.thumbnails?.high?.url ||
              sn?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${vid}`,
            publishedAt: sn?.publishedAt || null,
          });
        }
      } catch {
        /* ignore */
      }
      return true;
    });

    // Canlı: search=100 quota/kanal → sadece ilk 12 (günlük kotayı yakmamak için)
    const liveCheckIds = channelIds.slice(0, 12);
    await mapPool(liveCheckIds, 4, async (cid) => {
      try {
        const liveRes = await $fetch<{
          items?: Array<{
            id?: { videoId?: string };
            snippet?: {
              title?: string;
              thumbnails?: {
                medium?: { url?: string };
                high?: { url?: string };
              };
            };
          }>;
        }>("https://www.googleapis.com/youtube/v3/search", {
          query: {
            part: "snippet",
            channelId: cid,
            eventType: "live",
            type: "video",
            maxResults: 1,
            key: apiKey,
          },
          timeout: 10_000,
        });
        const liveItem = liveRes.items?.[0];
        const videoId = String(liveItem?.id?.videoId || "").trim();
        if (videoId) {
          liveByChannel.set(cid, {
            videoId,
            title: String(liveItem?.snippet?.title || "Live").trim(),
            thumb:
              liveItem?.snippet?.thumbnails?.high?.url ||
              liveItem?.snippet?.thumbnails?.medium?.url ||
              `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            url: `https://www.youtube.com/watch?v=${videoId}`,
          });
        }
      } catch {
        /* ignore — quota / no live */
      }
      return true;
    });

    const items = channelIds.map((cid) => {
      const ch = channelMap.get(cid);
      const title =
        ch?.snippet?.title ||
        (subsRes.items || []).find(
          (s) => s.snippet?.resourceId?.channelId === cid
        )?.snippet?.title ||
        "YouTube";
      const thumb =
        ch?.snippet?.thumbnails?.high?.url ||
        ch?.snippet?.thumbnails?.medium?.url ||
        null;
      const customUrl = ch?.snippet?.customUrl || null;
      const live = liveByChannel.get(cid) || null;

      return {
        channelId: cid,
        title,
        customUrl,
        thumb,
        url: customUrl
          ? `https://www.youtube.com/${customUrl}`
          : `https://www.youtube.com/channel/${cid}`,
        subscriberCount: ch?.statistics?.hiddenSubscriberCount
          ? null
          : ch?.statistics?.subscriberCount || null,
        hiddenSubscriberCount: Boolean(ch?.statistics?.hiddenSubscriberCount),
        viewCount: ch?.statistics?.viewCount || null,
        videoCount: ch?.statistics?.videoCount || null,
        latestVideo: latestByChannel.get(cid) || null,
        live,
      };
    });

    items.sort((a, b) => {
      if (a.live && !b.live) return -1;
      if (!a.live && b.live) return 1;
      return a.title.localeCompare(b.title, "tr");
    });

    return {
      success: true,
      data: {
        items,
        liveCount: items.filter((i) => i.live).length,
        count: items.length,
      },
      refreshedToken: refreshed,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 502,
      statusMessage: "Abonelik feed alınamadı",
      data: {
        message:
          error?.data?.error?.message ||
          error?.data?.message ||
          error?.message ||
          "YouTube abonelikleri okunamadı. Yeniden bağla veya izinleri kontrol et.",
      },
    });
  }
});
