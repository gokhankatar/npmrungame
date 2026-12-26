import {
  createYoutubeLinkTicket,
  decodeOAuthState,
  exchangeYoutubeCode,
  fetchMineYoutubeChannel,
  getYoutubeOAuthConfig,
  youtubeOAuthRedirectUri,
} from "../../../utils/integrations/youtube/youtubeOAuth";

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const err = String(q.error || "").trim();
  if (err) {
    return sendRedirect(
      event,
      `/auth/youtube/callback?error=${encodeURIComponent(err)}`,
      302
    );
  }

  const code = String(q.code || "").trim();
  const stateRaw = String(q.state || "").trim();
  const state = decodeOAuthState(stateRaw);

  if (!code || !state?.uid) {
    return sendRedirect(
      event,
      `/auth/youtube/callback?error=${encodeURIComponent("Geçersiz OAuth yanıtı")}`,
      302
    );
  }

  const { clientId, clientSecret } = getYoutubeOAuthConfig();
  if (!clientId || !clientSecret) {
    return sendRedirect(
      event,
      `/auth/youtube/callback?error=${encodeURIComponent("OAuth yapılandırması eksik")}`,
      302
    );
  }

  try {
    const redirectUri = youtubeOAuthRedirectUri(event);
    const token = await exchangeYoutubeCode({
      code,
      clientId,
      clientSecret,
      redirectUri,
    });

    const channel = await fetchMineYoutubeChannel(token.access_token);
    if (!channel) {
      return sendRedirect(
        event,
        `/auth/youtube/callback?error=${encodeURIComponent("YouTube kanalı bulunamadı")}`,
        302
      );
    }

    const ticket = createYoutubeLinkTicket({
      uid: state.uid,
      channelId: channel.channelId,
      title: channel.title,
      customUrl: channel.customUrl,
      thumb: channel.thumb,
      subscriberCount: channel.subscriberCount,
      viewCount: channel.viewCount,
      videoCount: channel.videoCount,
      accessToken: token.access_token,
      refreshToken: token.refresh_token || null,
      expiresAt: Date.now() + (token.expires_in || 3600) * 1000,
    });

    return sendRedirect(
      event,
      `/auth/youtube/callback?ticket=${encodeURIComponent(ticket)}`,
      302
    );
  } catch (e: any) {
    // Google'ın hata biçimleri farklı: OAuth token uçları {error, error_description} (string),
    // Data API ise {error: {code, message, errors:[{reason}]}} (nesne) döndürür. Nesneyi düz
    // string'e çevirince "[object Object]" çıkıyordu; gerçek mesajı çıkar ve sunucuya logla.
    const g = e?.data?.error;
    const msg =
      e?.data?.error_description ||
      (typeof g === "string" ? g : g?.message || g?.errors?.[0]?.reason) ||
      e?.message ||
      "YouTube bağlanamadı";
    console.error("[yt-oauth-callback] başarısız", {
      status: e?.status || e?.statusCode || e?.response?.status || g?.code,
      reason: g?.errors?.[0]?.reason,
      data: e?.data,
      message: e?.message,
    });
    return sendRedirect(
      event,
      `/auth/youtube/callback?error=${encodeURIComponent(String(msg))}`,
      302
    );
  }
});
