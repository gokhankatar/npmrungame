/** GET /api/play-fit/me — kalan analiz hakkı ve yapılmış analizler */
import { fitHandler } from "../../utils/modules/play-fit/playFitHttp";
import { fitMe } from "../../utils/modules/play-fit/playFitQuota";

export default defineEventHandler((event) => fitHandler(event, fitMe));
