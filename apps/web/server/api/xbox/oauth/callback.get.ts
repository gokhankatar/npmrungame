import {
  authenticateXboxLive,
  fetchXboxProfile,
} from "../../../utils/integrations/xbox/xboxApi";
import {
  createXboxLinkTicket,
  decodeXboxOAuthState,
  exchangeXboxCode,
  getXboxOAuthConfig,
  xboxOAuthRedirectUri,
} from "../../../utils/integrations/xbox/xboxOAuth";

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const err = String(q.error || "").trim();
  if (err) {
    const desc = String(q.error_description || err).trim();
    return sendRedirect(
      event,
      `/auth/xbox/callback?error=${encodeURIComponent(desc)}`,
      302
    );
  }

  const code = String(q.code || "").trim();
  const stateRaw = String(q.state || "").trim();
  const state = decodeXboxOAuthState(stateRaw);

  if (!code || !state?.uid) {
    return sendRedirect(
      event,
      `/auth/xbox/callback?error=${encodeURIComponent("Geçersiz OAuth yanıtı")}`,
      302
    );
  }

  const { clientId, clientSecret } = getXboxOAuthConfig();
  if (!clientId || !clientSecret) {
    return sendRedirect(
      event,
      `/auth/xbox/callback?error=${encodeURIComponent("OAuth yapılandırması eksik")}`,
      302
    );
  }

  try {
    const redirectUri = xboxOAuthRedirectUri(event);
    const token = await exchangeXboxCode({
      code,
      clientId,
      clientSecret,
      redirectUri,
    });

    const session = await authenticateXboxLive(token.access_token);
    const profile = await fetchXboxProfile(session);

    const ticket = createXboxLinkTicket({
      uid: state.uid,
      xuid: profile.xuid || session.xuid,
      gamertag: profile.gamertag,
      gamerpic: profile.gamerpic,
      gamerscore: profile.gamerscore,
      accessToken: token.access_token,
      refreshToken: token.refresh_token || null,
      expiresAt: Date.now() + (token.expires_in || 3600) * 1000,
    });

    return sendRedirect(
      event,
      `/auth/xbox/callback?ticket=${encodeURIComponent(ticket)}`,
      302
    );
  } catch (e: any) {
    const msg =
      e?.data?.error_description ||
      e?.data?.error ||
      e?.statusMessage ||
      e?.message ||
      "Xbox bağlanamadı";
    return sendRedirect(
      event,
      `/auth/xbox/callback?error=${encodeURIComponent(String(msg))}`,
      302
    );
  }
});
