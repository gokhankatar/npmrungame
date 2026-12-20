import { consumeYoutubeLinkTicket } from "../../../utils/integrations/youtube/youtubeOAuth";

export default defineEventHandler((event) => {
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
