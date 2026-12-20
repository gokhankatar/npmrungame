/** GET /api/play-fit/:igdbId — daha önce yapılmış analiz (hak harcamaz) */
import { fitHandler } from "../../utils/modules/play-fit/playFitHttp";
import { openFit } from "../../utils/modules/play-fit/playFitRun";

export default defineEventHandler((event) =>
  fitHandler(event, async (uid) => {
    const id = Number(getRouterParam(event, "id"));
    const result = Number.isSafeInteger(id) && id > 0 ? await openFit(uid, id) : null;
    if (!result) throw createError({ statusCode: 404, statusMessage: "not_found" });
    return result;
  })
);
