/** GET /api/play-fit/admin?uid=… → { rows: { [uid]: FitAdminRow } } — oyuncuların analiz hakları (yalnızca kanal sahibi) */
import { fitOwnerOnly, fitHandler } from "../../utils/modules/play-fit/playFitHttp";
import { fitAdminRows } from "../../utils/modules/play-fit/playFitQuota";

export default defineEventHandler((event) =>
  fitHandler(event, async (me) => {
    fitOwnerOnly(me);
    const uid = String(getQuery(event).uid || "").trim();
    if (uid && !/^[\w-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_uid" });
    return { rows: await fitAdminRows(uid || undefined) };
  })
);
