/**
 * POST /api/youtube/chapters/preview — transkript segmentlerinden bölüm üretir (yazmaz, sadece önizleme).
 * Gövde: { segments: [{s:number,text:string}], durationSec?, target?, emoji?, lang? }
 * Geliştirmede ya da kanal sahibinde açık. Gerçek Gemini çağrısı yapar.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { buildChapters, formatChapters, type TranscriptSegment } from "../../../utils/modules/youtube-chapters/chapters";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!import.meta.dev && !isChannelOwner(uid)) {
    throw createError({ statusCode: 403, statusMessage: "forbidden" });
  }
  rateLimit(`yt-chapters-preview:${uid}`, 20, 60_000);

  const body = (await readBody(event)) || {};
  const segments: TranscriptSegment[] = Array.isArray(body.segments)
    ? body.segments
        .map((s: any) => ({ s: Math.floor(Number(s?.s)), text: String(s?.text || "") }))
        .filter((s: TranscriptSegment) => Number.isFinite(s.s) && s.text)
    : [];
  if (segments.length < 3) throw createError({ statusCode: 400, statusMessage: "segments_required" });

  const chapters = await buildChapters(segments, {
    durationSec: Math.floor(Number(body.durationSec) || 0) || undefined,
    target: Math.floor(Number(body.target) || 0) || undefined,
    emoji: body.emoji !== false,
    lang: body.lang === "en" ? "en" : "tr",
  });

  return { ok: chapters.length >= 3, count: chapters.length, chapters, text: formatChapters(chapters) };
});
