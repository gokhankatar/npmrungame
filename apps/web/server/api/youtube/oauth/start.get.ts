import {
  buildGoogleAuthUrl,
  encodeOAuthState,
  getYoutubeOAuthConfig,
  youtubeOAuthRedirectUri,
} from "../../../utils/integrations/youtube/youtubeOAuth";

export default defineEventHandler((event) => {
  const { clientId, clientSecret } = getYoutubeOAuthConfig();
  if (!clientId || !clientSecret) {
    throw createError({
      statusCode: 500,
      statusMessage: "YouTube OAuth yapılandırılmamış",
      data: {
        message:
          ".env içine YOUTUBE_OAUTH_CLIENT_ID ve YOUTUBE_OAUTH_CLIENT_SECRET ekle (Google Cloud OAuth).",
      },
    });
  }

  const uid = String(getQuery(event).uid || "").trim();
  if (!uid || uid.length < 8) {
    throw createError({
      statusCode: 400,
      statusMessage: "uid gerekli",
    });
  }

  // write=1: bölüm (chapter) otomasyonu için açıklamaya yazabilen force-ssl kapsamını da iste.
  const write = String(getQuery(event).write || "") === "1";

  const redirectUri = youtubeOAuthRedirectUri(event);
  const state = encodeOAuthState(uid);
  const url = buildGoogleAuthUrl({ clientId, redirectUri, state, write });
  return sendRedirect(event, url, 302);
});
