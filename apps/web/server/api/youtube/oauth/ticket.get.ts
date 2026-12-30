import { consumeYoutubeLinkTicket } from "../../../utils/integrations/youtube/youtubeOAuth";
import { accountOf } from "../../../utils/modules/auth/session";
import { grantLinkTokensSafe } from "../../../utils/modules/play-fit/linkTokens";

export default defineEventHandler(async (event) => {
  const ticket = String(getQuery(event).ticket || "").trim();
  if (!ticket) {
    throw createError({ statusCode: 400, statusMessage: "ticket gerekli" });
  }

  const data = consumeYoutubeLinkTicket(ticket);
  if (!data) {
    throw createError({
      statusCode: 410,
      statusMessage: "Ticket geçersiz veya süresi dolmuş",
    });
  }

  // Hesap OAuth ile doğrulandı; bağlantıyı başlatan üyenin kendisi istiyorsa jetonu verilir
  const me = await accountOf(event).catch(() => null);
  if (me && me.uid === data.uid) await grantLinkTokensSafe(me.uid, { platform: "youtube", accountId: data.channelId });

  return {
    success: true,
    data: {
      uid: data.uid,
      channelId: data.channelId,
      title: data.title,
      customUrl: data.customUrl,
      thumb: data.thumb,
      subscriberCount: data.subscriberCount,
      viewCount: data.viewCount,
      videoCount: data.videoCount,
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      expiresAt: data.expiresAt,
    },
  };
});
