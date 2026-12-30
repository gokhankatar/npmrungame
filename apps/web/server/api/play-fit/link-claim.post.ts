/** POST /api/play-fit/link-claim { platform } → bağlı hesabın gelmemiş jetonu: hemen verilir ya da site sahibine talep düşer */
import { claimLinkTokens, isLinkPlatform } from "../../utils/modules/play-fit/linkClaims";
import { fitHandler } from "../../utils/modules/play-fit/playFitHttp";

export default defineEventHandler((event) =>
  fitHandler(event, async (uid) => {
    const { platform } = (await readBody(event)) || {};
    if (!isLinkPlatform(platform)) throw createError({ statusCode: 400, statusMessage: "bad_request" });
    return { state: await claimLinkTokens(uid, platform) };
  })
);
