/**
 * POST /api/watch-fit/suggest { taste, more? } — Ne izlesem önerileri (kendi kataloğumuzdan, dışarıya gitmez).
 * more: "Başka öner" (az önce gösterilenler geri plana itilir).
 * Her istek bir öneri turu düşer; tur bitince Ne oynasam jetonlarından biri harcanır (403 no_rights: jeton yok).
 */
import { cleanTaste, type WatchResult } from "~/utils/watch/watchFit";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { catalogStats } from "../../utils/modules/watch/mediaCatalog";
import { suggest, takeRound } from "../../utils/modules/watch/watchFitEngine";
import { fitMe } from "../../utils/modules/play-fit/playFitQuota";

export default defineEventHandler(async (event): Promise<WatchResult> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:suggest:${uid}`, 30, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event).catch(() => ({}))) || {};
  const stats = await catalogStats();
  if (!stats.films && !stats.series) throw createError({ statusCode: 503, statusMessage: "catalog_empty" });
  const rounds = await takeRound(uid);
  const { result } = await suggest(uid, cleanTaste(body.taste), body.more === true);
  const fit = await fitMe(uid).catch(() => null);
  return { ...result, rounds, tokens: fit?.left ?? 0 };
});
