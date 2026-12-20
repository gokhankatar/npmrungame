/**
 * POST /api/play-fit/analyze { igdbId | suggest: true, partial? } → { result, me }
 * suggest: oyunu oyuncu değil algoritma seçer.
 * partial: bağlı bir platform okunamadığında oyuncu "yine de analiz et" dedi.
 */
import { fitHandler } from "../../utils/modules/play-fit/playFitHttp";
import { runFit } from "../../utils/modules/play-fit/playFitRun";

export default defineEventHandler((event) =>
  fitHandler(event, async (uid) => {
    const body = (await readBody(event)) || {};
    const suggest = body.suggest === true;
    const igdbId = Number(body.igdbId);
    if (!suggest && (!Number.isSafeInteger(igdbId) || igdbId <= 0)) {
      throw createError({ statusCode: 400, statusMessage: "bad_game" });
    }
    return runFit(uid, suggest ? null : igdbId, body.partial === true);
  })
);
