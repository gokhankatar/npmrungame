/**
 * POST /api/youtube/chapters/dismiss — kuyruktan iş kaldırır. Sahip/dev.
 *  - { videoId }  → o işi tamamen siler
 *  - { clear: true } → hatalı + "Private video" (silinmiş/özel) çöp işleri toplu siler
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { clearStaleJobs, dismissJob } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`yt-chapters-dismiss:${uid}`, 40, 60_000);

  const body = (await readBody(event)) || {};
  if (body.clear === true) {
    const removed = await clearStaleJobs(uid);
    return { ok: true, removed };
  }

  const videoId = String(body.videoId || "").trim();
  if (!/^[\w-]{11}$/.test(videoId)) throw createError({ statusCode: 400, statusMessage: "videoId gerekli" });
  await dismissJob(uid, videoId);
  return { ok: true, removed: 1 };
});
