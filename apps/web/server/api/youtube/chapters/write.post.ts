/**
 * POST /api/youtube/chapters/write — üretilmiş bölümleri videonun açıklamasına yazar.
 * DIŞA DÖNÜK: herkese açık videoyu değiştirir; sahip panelden açıkça tetikler (onay-önce). Sahip/dev.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { writeOrQueue } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`yt-chapters-write:${uid}`, 15, 60_000);

  const body = (await readBody(event)) || {};
  const videoId = String(body.videoId || "").trim();
  if (!/^[\w-]{11}$/.test(videoId)) throw createError({ statusCode: 400, statusMessage: "videoId gerekli" });

  const { job, queued } = await writeOrQueue(uid, videoId, "chapters");
  return { ok: true, queued, job };
});
