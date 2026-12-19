/**
 * POST /api/play-fit/taste { taste, demo? }
 *  - Zevk anketini saklar → { me }
 *  - demo (yalnızca site sahibi): hiçbir şey saklamadan, hak düşmeden örnek öneri → { result }
 */
import { parseTaste } from "~/utils/playFitTaste";
import { fitHandler, fitOwnerOnly } from "../../utils/playFitHttp";
import { saveTaste } from "../../utils/playFitQuota";
import { runTaste } from "../../utils/playFitRun";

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
