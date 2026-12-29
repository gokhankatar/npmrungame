/**
 * POST /api/play-fit/admin { uid, bonus, was } → FitAdminRow (yalnızca kanal sahibi)
 * bonus: rozetlerden gelen hakka eklenecek toplam ek hak. was: ekranda görünen eski değer;
 * arada değişmişse 409 döner, böylece çift tıklama ya da tekrar denenen istek hakkı iki kez eklemez.
 */
import { fitOwnerOnly, fitHandler } from "../../utils/modules/play-fit/playFitHttp";
import { FIT_MAX_BONUS, setFitBonus } from "../../utils/modules/play-fit/playFitQuota";

export default defineEventHandler((event) =>
  fitHandler(event, async (me) => {
    fitOwnerOnly(me);
    const body = (await readBody(event)) || {};
    const uid = String(body.uid || "").trim();
    const ok = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= FIT_MAX_BONUS;
    if (!/^[\w-]{1,128}$/.test(uid) || !ok(body.bonus) || !ok(body.was)) {
      throw createError({ statusCode: 400, statusMessage: "bad_request" });
    }
    return setFitBonus(uid, body.bonus, body.was, me);
  })
);
