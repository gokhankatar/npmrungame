/** POST /api/youtube/chapters/generate — bir video için bölüm üret (YAZMAZ, önizleme). Sahip/dev. */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { generateJob } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`yt-chapters-gen:${uid}`, 20, 60_000);

  const body = (await readBody(event)) || {};
  const videoId = String(body.videoId || "").trim();
  if (!/^[\w-]{11}$/.test(videoId)) throw createError({ statusCode: 400, statusMessage: "videoId gerekli" });

  const job = await generateJob(uid, videoId, {
    title: String(body.title || "").trim() || undefined,
    playlistId: body.playlistId ? String(body.playlistId).trim() : null,
    thumb: body.thumb ? String(body.thumb).trim() : null,
    publishedAt: body.publishedAt ? String(body.publishedAt).trim() : null,
  });
  return { ok: job.status === "generated", job };
});
