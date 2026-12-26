/** GET /api/youtube/chapters/playlists — kanalın playlist'leri (seçim ekranı). Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { cached, wantsFresh } from "../../../utils/infra/cache";
import { getYoutubeOAuthConfig } from "../../../utils/integrations/youtube/youtubeOAuth";
import { requireUser } from "../../../utils/modules/auth/session";
import { getUser } from "../../../utils/modules/users/privateFields";
import {
  fetchChannelPlaylists,
  listJobs,
  playlistStampGauge,
  type PlaylistStampGauge,
} from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });

  const user = await getUser(uid);
  const channelId = String(user?.youtubeChannelId || "").trim();
  if (!channelId.startsWith("UC")) {
    throw createError({ statusCode: 422, statusMessage: "channel_missing", data: { message: "Önce YouTube kanalını bağla." } });
  }
  const { apiKey } = getYoutubeOAuthConfig();
  if (!apiKey) throw createError({ statusCode: 500, statusMessage: "api_key_missing" });

  const [playlists, jobs] = await Promise.all([fetchChannelPlaylists(apiKey, channelId, 50), listJobs(uid)]);

  // İşleri playlist'e göre say (written/generated/error). Bir işin playlistId'si üretildiği playlist'tir.
  const byPl = new Map<string, { written: number; generated: number; error: number; done: number }>();
  for (const j of jobs) {
    const pid = String(j.playlistId || "").trim();
    if (!pid) continue;
    const b = byPl.get(pid) || { written: 0, generated: 0, error: 0, done: 0 };
    if (j.status === "written") b.written++;
    else if (j.status === "generated") b.generated++;
    else if (j.status === "error") b.error++;
    b.done = b.written + b.generated + b.error;
    byPl.set(pid, b);
  }

  // Gauge: her playlist'te kaç videoda zaman damgası yok. 6 saat önbellek (ilk tarama sonrası anında).
  const jobMap = new Map(jobs.map((j) => [j.videoId, j]));
  const fresh = wantsFresh(getQuery(event) as Record<string, unknown>);
  const gauges = await Promise.all(
    playlists.map((p) =>
      cached<PlaylistStampGauge>(
        `yt:chap-gauge:${p.id}`,
        6 * 60 * 60,
        () => playlistStampGauge(apiKey, p.id, jobMap),
        { fresh }
      )
        .then((r) => r.data)
        .catch(() => null)
    )
  );

  return {
    playlists: playlists.map((p, i) => ({
      ...p,
      stats: byPl.get(p.id) || { written: 0, generated: 0, error: 0, done: 0 },
      gauge: gauges[i],
    })),
  };
});
