/** POST /api/admin/link-claims { uid, platform, approve } → jetonu verir ya da talebi reddeder (yalnızca site sahibi) */
import { decideClaim, isLinkPlatform } from "../../utils/modules/play-fit/linkClaims";
import { fitHandler, fitOwnerOnly } from "../../utils/modules/play-fit/playFitHttp";

export default defineEventHandler((event) =>
  fitHandler(event, async (me) => {
    fitOwnerOnly(me);
    const { uid, platform, approve } = (await readBody(event)) || {};
    if (!/^[\w-]{1,128}$/.test(String(uid)) || !isLinkPlatform(platform) || typeof approve !== "boolean") throw createError({ statusCode: 400, statusMessage: "bad_request" });
    await decideClaim(uid, platform, approve);
    return { ok: true };
  })
);
