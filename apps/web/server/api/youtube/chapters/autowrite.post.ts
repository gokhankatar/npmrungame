/**
 * POST /api/youtube/chapters/autowrite — üretilmiş işi KULLANICININ AYARINA göre otomatik yazar
 * (başlık + açıklama/bölüm). "Tümünü üret & yaz" bunu kullanır: bölümler her hâlükârda yazılır (forceChapters).
 * DIŞA DÖNÜK: herkese açık videoyu değiştirir; sahip tetikler. Sahip/dev.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { autoWriteJob } from "../../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`yt-chapters-autowrite:${uid}`, 20, 60_000);

  const body = (await readBody(event)) || {};
  const videoId = String(body.videoId || "").trim();
  if (!/^[\w-]{11}$/.test(videoId)) throw createError({ statusCode: 400, statusMessage: "videoId gerekli" });

  const job = await autoWriteJob(uid, videoId, { forceChapters: true });
  if (!job) throw createError({ statusCode: 404, statusMessage: "job_yok" });
  return { ok: true, job };
});
