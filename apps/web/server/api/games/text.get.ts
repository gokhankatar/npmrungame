import { gameText } from "../../utils/modules/translate/gameTextTr";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

/**
 * GET /api/games/text?id=IGDB&lang=tr|en → { summary, story, lang }
 * Türkçe istenip henüz çevrilmemişse bir kez çevrilir ve saklanır; çevrilemezse İngilizcesi döner (lang: "en").
 */
export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const id = Number(q.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  const tr = q.lang === "tr";
  const ip = getRequestIP(event, { xForwardedFor: true }) || "?";
  rateLimit(`games:text:${ip}`, 60, 60_000);
  const r = await gameText(id, tr);
  if (!r) throw createError({ statusCode: 404, statusMessage: "not_found" });
  const out = tr && r.tr ? r.tr : r.en;
  // Türkçe istenip İngilizcesi döndüyse kısa önbellek: çeviri birazdan hazır olabilir
  setHeader(event, "Cache-Control", `public, max-age=${tr && !r.tr ? 60 : 3600}`);
  return { summary: out.summary, story: out.story, lang: tr && r.tr ? "tr" : "en" };
});
