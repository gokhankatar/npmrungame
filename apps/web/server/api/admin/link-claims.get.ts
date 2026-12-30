/** GET /api/admin/link-claims → bekleyen bağlama jetonu talepleri (yalnızca site sahibi) */
import { pendingClaims } from "../../utils/modules/play-fit/linkClaims";
import { fitHandler, fitOwnerOnly } from "../../utils/modules/play-fit/playFitHttp";

export default defineEventHandler((event) =>
  fitHandler(event, async (uid) => {
    fitOwnerOnly(uid);
    return { claims: await pendingClaims() };
  })
);
