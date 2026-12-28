/** YouTube Data API yardımcıları — kota dostu (search.list ≈ 100 birim). */

import type { H3Event } from "h3";
import { cacheDelPrefix, cacheGet, cacheSet } from "../../infra/cache";
import { spendPublicYt } from "./youtubePublicGuard";

export const YT_HUB_CACHE_TTL_MS = 15 * 60 * 1000;
export const YT_HUB_CACHE_TTL_SEC = Math.round(YT_HUB_CACHE_TTL_MS / 1000);

export async function ytCacheGet<T>(key: string): Promise<T | null> {
  return cacheGet<T>(key);
}

export async function ytCacheSet<T>(
  key: string,
  value: T,
  ttlMs = YT_HUB_CACHE_TTL_MS
) {
  await cacheSet(key, value, Math.max(1, Math.round(ttlMs / 1000)));
}

export async function ytCacheClear(prefix?: string) {
  await cacheDelPrefix(prefix || "yt:");
}

export function isYoutubeQuotaError(error: any): boolean {
  const status = Number(error?.statusCode || error?.status || 0);
  const reason = String(
    error?.data?.error?.errors?.[0]?.reason ||
      error?.data?.error?.status ||
      ""
  ).toLowerCase();
  const msg = String(
    error?.data?.error?.message || error?.message || ""
  ).toLowerCase();

  if (status === 429) return true;
  if (reason.includes("quota") || reason.includes("rate")) return true;
  if (msg.includes("quota") || msg.includes("rate limit")) return true;
  return false;
}

export function throwYoutubeUpstreamError(
  error: any,
  fallbackStatusMessage: string
): never {
  if (isYoutubeQuotaError(error)) {
    throw createError({
      statusCode: 429,
      statusMessage: "YouTube API kotası doldu",
      data: {
        message:
          "YouTube günlük API kotası doldu. Birkaç saat sonra veya yarın tekrar dene. (search.list çok kota yer — hub artık uploads playlist kullanıyor.)",
        code: "youtube_quota",
      },
    });
  }

  throw createError({
    statusCode: Number(error?.statusCode || error?.status || 502) || 502,
    statusMessage: fallbackStatusMessage,
    data: {
      message:
        error?.data?.error?.message ||
        error?.message ||
        fallbackStatusMessage,
    },
  });
}

function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function ratio(a: number, b: number) {
  if (!b) return null;
  return a / b;
}

/** ISO-8601 duration (PT#H#M#S) → saniye */
export function parseYtDurationSec(raw: string | null | undefined): number {
  const s = String(raw || "").trim();
  if (!s) return 0;
  const m = s.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  return (
    Number(m[1] || 0) * 3600 +
    Number(m[2] || 0) * 60 +
    Number(m[3] || 0)
  );
}

/** YouTube Shorts genelde ≤60 sn (dikey format API’de yok — süre ile ayırıyoruz) */
export function isYtShort(durationSec: number, title?: string) {
  if (durationSec > 0 && durationSec <= 60) return true;
  const t = String(title || "").toLowerCase();
  return t.includes("#shorts") || t.includes("#short");
}

export type YtHubVideo = {
  id: string;
  title: string;
  thumb: string;
  url: string;
  publishedAt: string | null;
  viewCount: number;
  likeCount: number | null;
  commentCount: number | null;
  durationSec: number;
  isShort: boolean;
};

export type YtChannelHub = {
  channel: {
    channelId: string;
    title: string | null;
    customUrl: string | null;
    description: string | null;
    thumb: string | null;
    url: string;
    statistics: {
      subscriberCount?: string;
      viewCount?: string;
      videoCount?: string;
      hiddenSubscriberCount?: boolean;
    } | null;
  };
  insights: {
    channelAgeDays: number | null;
    statistics: {
      subscriberCount: number | null;
      hiddenSubscriberCount: boolean;
      viewCount: number;
      videoCount: number;
    };
    ratios: {
      viewsPerSubscriber: number | null;
      viewsPerVideo: number | null;
      subscribersPerVideo: number | null;
      viewsPerDay: number | null;
      subscribersPerDay: number | null;
      recentAvgViews: number | null;
      recentViewsShare: number | null;
    };
    recentVideos: YtHubVideo[];
  };
  popularVideos: YtHubVideo[];
  popularShorts: YtHubVideo[];
  recentVideos: YtHubVideo[];
  cached: boolean;
  scanned: number;
};

/**
 * Tek istekte kanal + son yüklemeler + popüler (view sıralı).
 * Kota: channels(1) + playlistItems(1) + videos(1) ≈ 3 birim (search yok).
 */
export async function fetchChannelHub(opts: {
  event: H3Event;
  apiKey: string;
  channelId: string;
  poolSize?: number;
  listSize?: number;
  fresh?: boolean;
}): Promise<YtChannelHub> {
  const channelId = opts.channelId;
  const poolSize = Math.min(50, Math.max(12, opts.poolSize || 40));
  const listSize = Math.min(12, Math.max(4, opts.listSize || 9));
  const cacheKey = `yt:hub:v3:${channelId}:${poolSize}:${listSize}`;

  if (!opts.fresh) {
    const cached = await ytCacheGet<YtChannelHub>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }
  await spendPublicYt(opts.event, 3); // channels + playlistItems + videos

  const channelRes = await $fetch<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        description?: string;
        publishedAt?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
      statistics?: Record<string, string | boolean>;
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  }>("https://www.googleapis.com/youtube/v3/channels", {
    query: {
      part: "snippet,statistics,contentDetails",
      id: channelId,
      key: opts.apiKey,
    },
    timeout: 12_000,
  });

  const ch = channelRes.items?.[0];
  if (!ch?.id) {
    // 404 kullanma — istemci "Page not found: /api/..." sanıyor
    throw createError({
      statusCode: 422,
      statusMessage: "YouTube kanalı bulunamadı",
      data: {
        message:
          "Bu channelId ile kanal bulunamadı. Hesap → YouTube’u yeniden bağla (ID yanlış/eski olabilir).",
        code: "youtube_channel_missing",
      },
    });
  }

  const uploadsId = String(
    ch.contentDetails?.relatedPlaylists?.uploads || ""
  ).trim();
  if (!uploadsId) {
    throw createError({
      statusCode: 502,
      statusMessage: "Uploads playlist yok",
      data: { message: "Kanalın yükleme listesi alınamadı." },
    });
  }

  const playlistRes = await $fetch<{
    items?: Array<{
      contentDetails?: { videoId?: string };
      snippet?: { publishedAt?: string };
    }>;
  }>("https://www.googleapis.com/youtube/v3/playlistItems", {
    query: {
      part: "contentDetails,snippet",
      playlistId: uploadsId,
      maxResults: poolSize,
      key: opts.apiKey,
    },
    timeout: 12_000,
  });

  const videoIds = (playlistRes.items || [])
    .map((i) => String(i.contentDetails?.videoId || "").trim())
    .filter(Boolean);

  let pool: YtHubVideo[] = [];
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
        contentDetails?: { duration?: string };
      }>;
    }>("https://www.googleapis.com/youtube/v3/videos", {
      query: {
        part: "snippet,statistics,contentDetails",
        id: videoIds.join(","),
        key: opts.apiKey,
      },
      timeout: 12_000,
    });

    pool = (vRes.items || []).map((v) => {
      const id = String(v.id || "");
      const title = String(v.snippet?.title || "Video");
      const durationSec = parseYtDurationSec(v.contentDetails?.duration);
      const short = isYtShort(durationSec, title);
      return {
        id,
        title,
        thumb:
          v.snippet?.thumbnails?.high?.url ||
          v.snippet?.thumbnails?.medium?.url ||
          `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        url: short
          ? `https://www.youtube.com/shorts/${id}`
          : `https://www.youtube.com/watch?v=${id}`,
        publishedAt: v.snippet?.publishedAt || null,
        viewCount: num(v.statistics?.viewCount),
        likeCount: v.statistics?.likeCount
          ? num(v.statistics.likeCount)
          : null,
        commentCount: v.statistics?.commentCount
          ? num(v.statistics.commentCount)
          : null,
        durationSec,
        isShort: short,
      };
    });
  }

  const recentVideos = [...pool]
    .sort((a, b) => {
      const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
      const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
      return tb - ta;
    })
    .slice(0, listSize);

  const longForm = pool.filter((v) => !v.isShort);
  const shortsPool = pool.filter((v) => v.isShort);

  const popularVideos = [...longForm]
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, listSize);

  const popularShorts = [...shortsPool]
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, listSize);

  const stats = ch.statistics || {};
  const subs = stats.hiddenSubscriberCount
    ? null
    : num(stats.subscriberCount);
  const views = num(stats.viewCount);
  const videos = num(stats.videoCount);

  const recentForInsights = recentVideos.slice(0, 10);
  const recentViewsSum = recentForInsights.reduce(
    (a, v) => a + v.viewCount,
    0
  );
  const recentAvgViews = recentForInsights.length
    ? recentViewsSum / recentForInsights.length
    : null;

  const channelAgeDays = (() => {
    const raw = ch.snippet?.publishedAt;
    if (!raw) return null;
    const t = Date.parse(raw);
    if (!Number.isFinite(t)) return null;
    return Math.max(1, Math.round((Date.now() - t) / 86_400_000));
  })();

  const customUrl = ch.snippet?.customUrl || null;
  const hub: YtChannelHub = {
    channel: {
      channelId: ch.id,
      title: ch.snippet?.title || null,
      customUrl,
      description: ch.snippet?.description || null,
      thumb: (() => {
        const raw =
          ch.snippet?.thumbnails?.medium?.url ||
          ch.snippet?.thumbnails?.high?.url ||
          ch.snippet?.thumbnails?.default?.url ||
          "";
        // ggpht localhost’ta referrer ile 403 olabiliyor; googleusercontent daha stabil
        return raw
          ? raw.replace("yt3.ggpht.com", "yt3.googleusercontent.com")
          : null;
      })(),
      url: customUrl
        ? `https://www.youtube.com/${customUrl}`
        : `https://www.youtube.com/channel/${ch.id}`,
      statistics: {
        subscriberCount:
          stats.subscriberCount != null
            ? String(stats.subscriberCount)
            : undefined,
        viewCount:
          stats.viewCount != null ? String(stats.viewCount) : undefined,
        videoCount:
          stats.videoCount != null ? String(stats.videoCount) : undefined,
        hiddenSubscriberCount: Boolean(stats.hiddenSubscriberCount),
      },
    },
    insights: {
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
          views > 0 && recentForInsights.length
            ? (recentViewsSum / views) * 100
            : null,
      },
      recentVideos: recentForInsights,
    },
    popularVideos,
    popularShorts,
    recentVideos,
    cached: false,
    scanned: pool.length,
  };

  await ytCacheSet(cacheKey, { ...hub, cached: true });
  return hub;
}

export type YtUploadTitle = { id: string; title: string; publishedAt: string | null };

/**
 * Kanalın son yüklemelerinin yalnızca başlıkları (Keşfet'te oyuncunun kendi oyun videosunu bulmak için).
 * Yüklemeler listesi kanal kimliğinden türer (UC… → UU…): sayfa başına 1 kota birimi. 6 saat önbellekte.
 */
export async function fetchChannelUploadTitles(apiKey: string, channelId: string, max = 150): Promise<YtUploadTitle[]> {
  if (!/^UC[\w-]{22}$/.test(channelId)) return [];
  const key = `yt:uploads:v1:${channelId}:${max}`;
  const hit = await ytCacheGet<YtUploadTitle[]>(key);
  if (hit) return hit;
  const out: YtUploadTitle[] = [];
  let pageToken: string | undefined;
  do {
    const r = await $fetch<{ nextPageToken?: string; items?: { snippet?: { title?: string; publishedAt?: string; resourceId?: { videoId?: string } } }[] }>(
      "https://www.googleapis.com/youtube/v3/playlistItems",
      { query: { part: "snippet", playlistId: `UU${channelId.slice(2)}`, maxResults: 50, pageToken, key: apiKey }, timeout: 12_000 }
    );
    for (const it of r.items || []) {
      const id = String(it.snippet?.resourceId?.videoId || "");
      if (/^[\w-]{11}$/.test(id)) out.push({ id, title: String(it.snippet?.title || ""), publishedAt: it.snippet?.publishedAt || null });
    }
    pageToken = r.nextPageToken;
  } while (pageToken && out.length < max);
  await ytCacheSet(key, out, 6 * 3600_000);
  return out;
}
