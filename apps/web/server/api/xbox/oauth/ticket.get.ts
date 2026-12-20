import { consumeXboxLinkTicket } from "../../../utils/integrations/xbox/xboxOAuth";

export default defineEventHandler((event) => {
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
