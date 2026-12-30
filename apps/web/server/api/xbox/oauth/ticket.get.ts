import { consumeXboxLinkTicket } from "../../../utils/integrations/xbox/xboxOAuth";
import { accountOf } from "../../../utils/modules/auth/session";
import { grantLinkTokensSafe } from "../../../utils/modules/play-fit/linkTokens";

export default defineEventHandler(async (event) => {
  const ticket = String(getQuery(event).ticket || "").trim();
  if (!ticket) {
    throw createError({ statusCode: 400, statusMessage: "ticket gerekli" });
  }

  const data = consumeXboxLinkTicket(ticket);
  if (!data) {
    throw createError({
      statusCode: 410,
      statusMessage: "Ticket geçersiz veya süresi dolmuş",
    });
  }

  // Hesap OAuth ile doğrulandı; bağlantıyı başlatan üyenin kendisi istiyorsa jetonu verilir
  const me = await accountOf(event).catch(() => null);
  if (me && me.uid === data.uid) await grantLinkTokensSafe(me.uid, { platform: "xbox", accountId: data.xuid });

  return {
    success: true,
    data: {
      uid: data.uid,
      xuid: data.xuid,
      gamertag: data.gamertag,
      gamerpic: data.gamerpic,
      gamerscore: data.gamerscore,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAt: data.expiresAt,
    },
  };
});
