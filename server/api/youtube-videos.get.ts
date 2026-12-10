import {
  fetchChannelHub,
  throwYoutubeUpstreamError,
  ytCacheGet,
  ytCacheSet,
  type YtHubVideo,
} from "../utils/youtubeApi";

type TrendVideo = {
  id: string;
  title: string;
  thumb: string;
  url: string;
  publishedAt: string | null;
  viewCount: number;
  isShort: boolean;
  channelId: string;
  channelTitle: string | null;
  channelThumb: string | null;
  source: "owner" | "community";
};

function mapVideo(
  v: YtHubVideo,
  meta: {
    channelId: string;
    channelTitle: string | null;
    channelThumb: string | null;
    source: "owner" | "community";
  }
): TrendVideo {
  return {
    id: v.id,
    title: v.title,
    thumb: v.thumb,
    url: v.url,
    publishedAt: v.publishedAt,
    viewCount: Number(v.viewCount || 0),
    isShort: Boolean(v.isShort),
    channelId: meta.channelId,
    channelTitle: meta.channelTitle,
    channelThumb: meta.channelThumb,
    source: meta.source,
  };
}

function uniqChannels(ids: string[], ownerId: string) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const id = String(raw || "").trim();
    if (!id.startsWith("UC") || id.length < 10) continue;
    if (id === ownerId) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Trend videolar + Shorts.
 * - Owner kanal (YOUTUBE_CHANNEL_ID)
 * - İsteğe bağlı community channelId listesi (`channels=UC..,UC..`)
 * Mix: ~yarısı owner, kalanı community’den en çok izlenenler.
 * Shorts: süre ≤60sn veya #shorts — ayrı dizi.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const apiKey = String(config.youtube_api_key || "").trim();
  const q = getQuery(event);
  const ownerId = String(
    q.channelId || config.youtube_channel_id || ""
  ).trim();
  const maxResults = Math.min(
    12,
    Math.max(1, Number(q.maxResults) || 6)
  );
  const shortsMax = Math.min(8, Math.max(0, Number(q.shortsMax) || 6));
  const fresh =
    q.fresh === "1" || q.fresh === "true" || q.fresh === true;
  const communityIds = uniqChannels(
    String(q.channels || "")
      .split(",")
      .map((s) => s.trim()),
    ownerId
  ).slice(0, 6);

  if (!ownerId || !apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YouTube config eksik",
      data: { message: "YOUTUBE_API_KEY / channelId gerekli." },
    });
  }

  const thinKey = `yt:trend-mix:v4:${ownerId}:${communityIds.join(",")}:${maxResults}:${shortsMax}`;
  if (!fresh) {
    const hit = await ytCacheGet<{
      success: true;
      videos: TrendVideo[];
      shorts: TrendVideo[];
    }>(thinKey);
    if (hit) {
      setHeader(event, "X-Cache", "hit");
      return hit;
    }
  }

  try {
    const ownerHub = await fetchChannelHub({
      apiKey,
      channelId: ownerId,
      listSize: Math.max(maxResults, shortsMax, 8),
      fresh: Boolean(fresh),
    });

    const ownerMeta = {
      channelId: ownerId,
      channelTitle: ownerHub.channel.title,
      channelThumb: ownerHub.channel.thumb,
      source: "owner" as const,
    };

    const communityHubs = await Promise.all(
      communityIds.map(async (id) => {
        try {
          const hub = await fetchChannelHub({
            apiKey,
            channelId: id,
            listSize: 8,
            poolSize: 24,
            fresh: Boolean(fresh),
          });
          return { id, hub };
        } catch {
          return null;
        }
      })
    );

    const ownerLong = (ownerHub.popularVideos || [])
      .filter((v) => !v.isShort)
      .map((v) => mapVideo(v, ownerMeta));

    const communityLong: TrendVideo[] = [];
    const communityShorts: TrendVideo[] = [];
    for (const row of communityHubs) {
      if (!row) continue;
      const meta = {
        channelId: row.id,
        channelTitle: row.hub.channel.title,
        channelThumb: row.hub.channel.thumb,
        source: "community" as const,
      };
      for (const v of row.hub.popularVideos || []) {
        if (!v.isShort) communityLong.push(mapVideo(v, meta));
      }
      for (const v of row.hub.popularShorts || []) {
        communityShorts.push(mapVideo(v, meta));
      }
      // eski cache’de popularShorts yoksa pool’daki short’lar popularVideos’a karışmış olabilir
      for (const v of row.hub.recentVideos || []) {
        if (v.isShort) communityShorts.push(mapVideo(v, meta));
      }
    }

    communityLong.sort((a, b) => b.viewCount - a.viewCount);
    communityShorts.sort((a, b) => b.viewCount - a.viewCount);

    // Mix: en az 2 owner slot, kalanı community (yoksa owner ile doldur)
    const ownerSlots = Math.max(
      2,
      Math.min(ownerLong.length, Math.ceil(maxResults / 2))
    );
    const communitySlots = Math.max(0, maxResults - ownerSlots);
    const picked: TrendVideo[] = [];
    const seen = new Set<string>();

    const pushUnique = (list: TrendVideo[], n: number) => {
      let added = 0;
      for (const v of list) {
        if (added >= n) break;
        if (seen.has(v.id)) continue;
        seen.add(v.id);
        picked.push(v);
        added += 1;
      }
      return added;
    };

    pushUnique(ownerLong, ownerSlots);
    const gotCommunity = pushUnique(communityLong, communitySlots);
    if (gotCommunity < communitySlots) {
      pushUnique(ownerLong, communitySlots - gotCommunity);
    }
    // hâlâ eksikse owner recent
    if (picked.length < maxResults) {
      pushUnique(
        (ownerHub.recentVideos || [])
          .filter((v) => !v.isShort)
          .map((v) => mapVideo(v, ownerMeta)),
        maxResults - picked.length
      );
    }

    const ownerShorts = (ownerHub.popularShorts || []).map((v) =>
      mapVideo(v, ownerMeta)
    );
    const shortsPool = [...ownerShorts, ...communityShorts].sort(
      (a, b) => b.viewCount - a.viewCount
    );
    const shorts: TrendVideo[] = [];
    const shortSeen = new Set<string>();
    for (const v of shortsPool) {
      if (shorts.length >= shortsMax) break;
      if (shortSeen.has(v.id)) continue;
      shortSeen.add(v.id);
      shorts.push(v);
    }

    const payload = {
      success: true as const,
      videos: picked.slice(0, maxResults),
      shorts,
      meta: {
        ownerChannelId: ownerId,
        communityChannels: communityIds.length,
        ownerSlots,
        communityFilled: gotCommunity,
      },
    };
    await ytCacheSet(thinKey, payload);
    setHeader(event, "X-Cache", fresh ? "bypass" : "miss");
    return payload;
  } catch (error: any) {
    if (error?.statusCode && error?.data) throw error;
    throwYoutubeUpstreamError(error, "YouTube videoları alınamadı");
  }
});
