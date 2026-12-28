import {
  fetchChannelHub,
  throwYoutubeUpstreamError,
  ytCacheGet,
  ytCacheSet,
  type YtHubVideo,
} from "../../utils/integrations/youtube/youtubeApi";

import { allowYtFresh, isYtChannelId } from "../../utils/integrations/youtube/youtubePublicGuard";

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
    if (!isYtChannelId(id)) continue;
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
 * Eşit havuz: owner + community, son yüklemeler içinde en çok izlenenler (kanal başına ≤2).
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
  const shortsMax = Math.min(12, Math.max(0, Number(q.shortsMax) || 6));
  const communityIds = uniqChannels(
    String(q.channels || "")
      .split(",")
      .map((s) => s.trim()),
    ownerId
  ).slice(0, 10);

  if (!isYtChannelId(ownerId) || !apiKey) {
    throw createError({
      statusCode: 500,
      statusMessage: "YouTube config eksik",
      data: { message: "YOUTUBE_API_KEY / channelId gerekli." },
    });
  }

  const fresh = await allowYtFresh(q, ownerId);
  const thinKey = `yt:trend-mix:v6:${ownerId}:${[...communityIds].sort().join(",")}:${maxResults}:${shortsMax}`;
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
      event,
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
            event,
            apiKey,
            channelId: id,
            listSize: 8,
            // Shorts satırını doldurmak için daha geniş son-yükleme havuzu
            poolSize: 40,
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

    // Eşit havuz: sahip kanal da diğerleri gibi — sadece (son yüklemeler içinde) izlenmeye göre.
    // Tek kanal listeyi doldurmasın diye kanal başına en fazla PER_CHANNEL; eksik kalırsa kural gevşer.
    const PER_CHANNEL = 2;
    const ownerShorts = (ownerHub.popularShorts || []).map((v) =>
      mapVideo(v, ownerMeta)
    );
    const pickTop = (list: TrendVideo[], limit: number) => {
      const sorted = [...list].sort((a, b) => b.viewCount - a.viewCount);
      const out: TrendVideo[] = [];
      const seen = new Set<string>();
      const perChannel = new Map<string, number>();
      for (const v of sorted) {
        if (out.length >= limit) break;
        if (seen.has(v.id)) continue;
        if ((perChannel.get(v.channelId) || 0) >= PER_CHANNEL) continue;
        seen.add(v.id);
        perChannel.set(v.channelId, (perChannel.get(v.channelId) || 0) + 1);
        out.push(v);
      }
      for (const v of sorted) {
        if (out.length >= limit) break;
        if (seen.has(v.id)) continue;
        seen.add(v.id);
        out.push(v);
      }
      // seçilenleri yine izlenmeye göre diz
      return out.sort((a, b) => b.viewCount - a.viewCount);
    };

    let picked = pickTop([...ownerLong, ...communityLong], maxResults);
    // hâlâ eksikse sahip kanalın son videoları
    if (picked.length < maxResults) {
      const have = new Set(picked.map((v) => v.id));
      const fill = (ownerHub.recentVideos || [])
        .filter((v) => !v.isShort && !have.has(v.id))
        .map((v) => mapVideo(v, ownerMeta))
        .slice(0, maxResults - picked.length);
      picked = [...picked, ...fill];
    }
    const shorts = pickTop([...ownerShorts, ...communityShorts], shortsMax);

    const payload = {
      success: true as const,
      videos: picked.slice(0, maxResults),
      shorts,
      meta: {
        ownerChannelId: ownerId,
        communityChannels: communityIds.length,
        mode: "equal" as const,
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
