/**
 * GET /api/play-fit/check → { games: FitPickItem[] }
 * Öneriden önce "bunlardan bitirdiğin var mı?" için en olası oyunlar. Hak düşmez, hiçbir şey kaydetmez.
 */
import { fitHandler } from "../../utils/modules/play-fit/playFitHttp";
import { fitCheck } from "../../utils/modules/play-fit/playFitRun";

export default defineEventHandler((event) => fitHandler(event, async (uid) => ({ games: await fitCheck(uid) })));
