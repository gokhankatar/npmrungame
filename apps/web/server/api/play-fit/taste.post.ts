/**
 * POST /api/play-fit/taste { taste, demo? }
 *  - Zevk anketini saklar → { me }
 *  - demo (yalnızca site sahibi): hiçbir şey saklamadan, hak düşmeden örnek öneri → { result }
 */
import { parseTaste } from "~/utils/play-fit/playFitTaste";
import { fitHandler, fitOwnerOnly } from "../../utils/modules/play-fit/playFitHttp";
import { saveTaste } from "../../utils/modules/play-fit/playFitQuota";
import { runTaste } from "../../utils/modules/play-fit/playFitRun";

export default defineEventHandler((event) =>
  fitHandler(event, async (uid) => {
    const body = (await readBody(event)) || {};
    const taste = parseTaste(body.taste);
    if (!taste) throw createError({ statusCode: 400, statusMessage: "bad_taste" });
    if (body.demo === true) {
      fitOwnerOnly(uid);
      return { result: await runTaste(taste, null) };
    }
    return { me: await saveTaste(uid, taste) };
  })
);
