import { createSign } from "node:crypto";

/**
 * Google Analytics 4 Data API (servis hesabı ile, ek paket yok).
 * Env: GA4_PROPERTY_ID, GA4_CLIENT_EMAIL, GA4_PRIVATE_KEY
 */

/** Kanal sahibi — app/utils/games/channelOwnerGames.ts içindeki CHANNEL_OWNER_UID ile aynı olmalı */
export const SERVER_OWNER_UID = "SKbks0jF2lfrh6GHBka5bi7j48f1";

type TokenCache = { token: string; exp: number } | null;
let tokenCache: TokenCache = null;

function b64url(input: string | Buffer) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

export function ga4Configured() {
  const c = useRuntimeConfig();
  if (!c.ga4_property_id) return false;
  const viaOauth = !!(
    c.ga4_refresh_token &&
    (c.ga4_oauth_client_id || c.youtube_oauth_client_id) &&
    (c.ga4_oauth_client_secret || c.youtube_oauth_client_secret)
  );
  const viaServiceAccount = !!(c.ga4_client_email && c.ga4_private_key);
  return viaOauth || viaServiceAccount;
}

/** Kendi Google hesabınla alınmış refresh token (servis hesabı GA'ya eklenemezse) */
async function getAccessTokenViaRefreshToken(): Promise<string> {
  const c = useRuntimeConfig();
  const res = await $fetch<{ access_token: string; expires_in: number }>(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: String(c.ga4_refresh_token),
        client_id: String(c.ga4_oauth_client_id || c.youtube_oauth_client_id),
        client_secret: String(
          c.ga4_oauth_client_secret || c.youtube_oauth_client_secret
        ),
      }).toString(),
    }
  );
  tokenCache = {
    token: res.access_token,
    exp: Date.now() + (res.expires_in || 3600) * 1000,
  };
  return res.access_token;
}

async function getAccessToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.exp - 60_000) {
    return tokenCache.token;
  }
  const c = useRuntimeConfig();
  if (c.ga4_refresh_token) return getAccessTokenViaRefreshToken();
  const email = String(c.ga4_client_email || "");
  // .env'de \n kaçışlı gelebilir
  const key = String(c.ga4_private_key || "").replace(/\\n/g, "\n");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64url(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const sig = b64url(signer.sign(key));
  const assertion = `${header}.${claim}.${sig}`;

  const res = await $fetch<{ access_token: string; expires_in: number }>(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
    }
  );
  tokenCache = {
    token: res.access_token,
    exp: Date.now() + (res.expires_in || 3600) * 1000,
  };
  return res.access_token;
}

export type Ga4Row = { dims: string[]; mets: number[] };

export type Ga4ReportRequest = Record<string, unknown>;

/** Tek seferde en fazla 5 rapor */
export async function ga4BatchReports(
  requests: Ga4ReportRequest[]
): Promise<Array<Ga4Row[] | null>> {
  const c = useRuntimeConfig();
  const property = String(c.ga4_property_id || "").replace(/^properties\//, "");
  const token = await getAccessToken();
  const res = await $fetch<{
    reports?: Array<{
      rows?: Array<{
        dimensionValues?: Array<{ value?: string }>;
        metricValues?: Array<{ value?: string }>;
      }>;
    }>;
  }>(
    `https://analyticsdata.googleapis.com/v1beta/properties/${property}:batchRunReports`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: { requests },
    }
  );
  return requests.map((_, i) => {
    const rep = res.reports?.[i];
    if (!rep) return null;
    return (rep.rows || []).map((r) => ({
      dims: (r.dimensionValues || []).map((d) => String(d.value ?? "")),
      mets: (r.metricValues || []).map((m) => Number(m.value ?? 0)),
    }));
  });
}

/** Firebase ID token → uid (firebase-admin olmadan, Identity Toolkit) */
export async function uidFromIdToken(idToken: string): Promise<string | null> {
  return (await accountFromIdToken(idToken))?.uid ?? null;
}

/** Firebase oturumunun hesabı; e-posta küçük harfe çevrilir */
export async function accountFromIdToken(idToken: string): Promise<{ uid: string; email: string | null } | null> {
  const c = useRuntimeConfig();
  const key = String(c.public.firebaseApiKey || "");
  if (!idToken || !key) return null;
  try {
    const res = await $fetch<{ users?: Array<{ localId?: string; email?: string }> }>(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${key}`,
      { method: "POST", body: { idToken } }
    );
    const u = res.users?.[0];
    return u?.localId ? { uid: u.localId, email: String(u.email || "").trim().toLowerCase() || null } : null;
  } catch {
    return null;
  }
}
