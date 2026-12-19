/** GET /api/play-fit/me — kalan analiz hakkı ve yapılmış analizler */
import { fitHandler } from "../../utils/playFitHttp";
import { fitMe } from "../../utils/playFitQuota";

export default defineEventHandler((event) => fitHandler(event, fitMe));
