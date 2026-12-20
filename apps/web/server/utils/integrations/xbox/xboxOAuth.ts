import { randomBytes } from "node:crypto";

export type XboxLinkTicket = {
  uid: string;
  xuid: string;
  gamertag: string;
  gamerpic: string | null;
  gamerscore: number | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

type TicketRow = XboxLinkTicket & { expires: number };

const globalStore = globalThis as typeof globalThis & {
  __xboxLinkTickets?: Map<string, TicketRow>;
};

function ticketMap() {
  if (!globalStore.__xboxLinkTickets) {
    globalStore.__xboxLinkTickets = new Map();
  }
  return globalStore.__xboxLinkTickets;
}

export function getXboxOAuthConfig() {
  const config = useRuntimeConfig();
  const clientId = String(
    config.xbox_oauth_client_id || process.env.XBOX_OAUTH_CLIENT_ID || ""
  ).trim();
  const clientSecret = String(
    config.xbox_oauth_client_secret ||
      process.env.XBOX_OAUTH_CLIENT_SECRET ||
      ""
  ).trim();
  return { clientId, clientSecret };
}

export function xboxOAuthRedirectUri(
  event: Parameters<typeof getRequestURL>[0]
) {
  const url = getRequestURL(event);
  const origin = String(url.origin || "").replace(/\/$/, "");
  const host = String(url.hostname || "").toLowerCase();
  const isLocal =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local");

  // Canlıda www / apex karışmasın diye sabit site URL (local’de request origin)
  if (!isLocal) {
    const config = useRuntimeConfig();
    const configured = String(
      process.env.XBOX_OAUTH_REDIRECT_URI ||
        config.public?.siteUrl ||
        ""
    )
      .trim()
      .replace(/\/$/, "");
    if (configured) {
      return `${configured}/api/xbox/oauth/callback`;
    }
  }

  return `${origin}/api/xbox/oauth/callback`;
}

export function buildXboxAuthUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}) {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    response_type: "code",
    redirect_uri: opts.redirectUri,
    scope: "xboxlive.signin xboxlive.offline_access",
    response_mode: "query",
    state: opts.state,
    prompt: "select_account",
  });
  return `https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize?${params.toString()}`;
}

export function encodeXboxOAuthState(uid: string) {
  const payload = {
    uid,
    n: randomBytes(8).toString("hex"),
    t: Date.now(),
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeXboxOAuthState(raw: string): { uid: string } | null {
  try {
    const json = Buffer.from(String(raw), "base64url").toString("utf8");
    const data = JSON.parse(json) as { uid?: string; t?: number };
    if (!data.uid || typeof data.uid !== "string") return null;
    if (data.t && Date.now() - data.t > 20 * 60 * 1000) return null;
    return { uid: data.uid };
  } catch {
    return null;
  }
}

export async function exchangeXboxCode(opts: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}) {
  const body = new URLSearchParams({
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    code: opts.code,
    redirect_uri: opts.redirectUri,
    grant_type: "authorization_code",
  });
  return await $fetch<{
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    token_type: string;
    scope?: string;
  }>("https://login.microsoftonline.com/consumers/oauth2/v2.0/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}

export async function refreshXboxAccessToken(opts: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}) {
  const body = new URLSearchParams({
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    refresh_token: opts.refreshToken,
    grant_type: "refresh_token",
    scope: "xboxlive.signin xboxlive.offline_access",
  });
  return await $fetch<{
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  }>("https://login.microsoftonline.com/consumers/oauth2/v2.0/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}

export function createXboxLinkTicket(data: XboxLinkTicket) {
  const id = randomBytes(18).toString("hex");
  ticketMap().set(id, { ...data, expires: Date.now() + 5 * 60 * 1000 });
  return id;
}

export function consumeXboxLinkTicket(id: string): XboxLinkTicket | null {
  const map = ticketMap();
  const row = map.get(id);
  map.delete(id);
  if (!row) return null;
  if (row.expires < Date.now()) return null;
  const { expires: _e, ...data } = row;
  return data;
}
