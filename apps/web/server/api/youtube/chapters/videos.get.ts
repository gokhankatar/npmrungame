/** GET /api/youtube/chapters/videos?playlistId= — playlist videoları + her birinin iş durumu. Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { getYoutubeOAuthConfig } from "../../../utils/integrations/youtube/youtubeOAuth";
import { requireUser } from "../../../utils/modules/auth/session";
import { cacheSet } from "../../../utils/infra/cache";
import {
  countDescriptionChapters,
  fetchPlaylistVideos,
  fetchVideoDescriptions,
  listJobs,
  type PlaylistStampGauge,
} from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });

  const playlistId = String(getQuery(event).playlistId || "").trim();
  if (!playlistId) throw createError({ statusCode: 400, statusMessage: "playlistId gerekli" });
  const { apiKey } = getYoutubeOAuthConfig();
  if (!apiKey) throw createError({ statusCode: 500, statusMessage: "api_key_missing" });

  const [vids, jobs] = await Promise.all([fetchPlaylistVideos(apiKey, playlistId, 50), listJobs(uid)]);
  const jobMap = new Map(jobs.map((j) => [j.videoId, j]));
  const videos = vids.map((v) => {
    const job = jobMap.get(v.id);
    return {
      ...v,
      status: job?.status || "none",
      chapterCount: job?.chapterCount || 0,
      chaptersText: job?.chaptersText || null,
      error: job?.error || null,
      nextCheckAt: job?.nextCheckAt || null,
      pendingWrite: job?.pendingWrite || null,
      writtenAt: job?.writtenAt || null,
      progress: (job?.status === "queued" && job?.progress) || null,
      suggestedTitle: job?.suggestedTitle || null,
      suggestedDescription: job?.suggestedDescription || null,
      titleWrittenAt: job?.titleWrittenAt || null,
      descWrittenAt: job?.descWrittenAt || null,
    };
  });

  // Bizim kaydımız olmayan ("none"/"error") videolarda YouTube'da zaten damga var mı? (1 ekstra çağrı)
  const checkIds = videos.filter((v) => v.status === "none" || v.status === "error").map((v) => v.id);
  if (checkIds.length) {
    try {
      const descs = await fetchVideoDescriptions(apiKey, checkIds);
      for (const v of videos) {
        if (v.status !== "none" && v.status !== "error") continue;
        const n = countDescriptionChapters(descs.get(v.id) || "");
        if (n >= 3) {
          v.status = "external";
          v.chapterCount = n;
        }
      }
    } catch {
      // açıklama çekilemezse mevcut durumları koru
    }
  }

  // Bu playlist'in gauge önbelleğini taze statülerle güncelle (kartlarda "N damga yok").
  const withStamps = videos.filter((v) => v.status === "written" || v.status === "external").length;
  const gauge: PlaylistStampGauge = {
    total: videos.length,
    withStamps,
    missing: Math.max(0, videos.length - withStamps),
  };
  await cacheSet(`yt:chap-gauge:${playlistId}`, gauge, 6 * 60 * 60);

  return { playlistId, videos };
});
