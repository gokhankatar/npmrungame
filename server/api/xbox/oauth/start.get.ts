import {
  buildXboxAuthUrl,
  encodeXboxOAuthState,
  getXboxOAuthConfig,
  xboxOAuthRedirectUri,
} from "../../../utils/integrations/xbox/xboxOAuth";

export default defineEventHandler((event) => {
  const { clientId, clientSecret } = getXboxOAuthConfig();
  if (!clientId || !clientSecret) {
    return sendRedirect(
      event,
      `/auth/xbox/callback?error=${encodeURIComponent(
        "Xbox OAuth yapılandırılmamış. .env içine XBOX_OAUTH_CLIENT_ID ve XBOX_OAUTH_CLIENT_SECRET ekle (Azure → App registration, Personal Microsoft accounts)."
      )}`,
      302
    );
  }

  const uid = String(getQuery(event).uid || "").trim();
  if (!uid || uid.length < 8) {
    return sendRedirect(
      event,
      `/auth/xbox/callback?error=${encodeURIComponent("uid gerekli")}`,
      302
    );
  }

  const redirectUri = xboxOAuthRedirectUri(event);
  const state = encodeXboxOAuthState(uid);
  const url = buildXboxAuthUrl({ clientId, redirectUri, state });
  return sendRedirect(event, url, 302);
});
