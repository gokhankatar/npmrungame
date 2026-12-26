import { randomBytes } from "node:crypto";

export type YoutubeLinkTicket = {
  uid: string;
  channelId: string;
  title: string;
  customUrl: string | null;
  thumb: string | null;
  subscriberCount: string | null;
  viewCount: string | null;
  videoCount: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

type TicketRow = YoutubeLinkTicket & { expires: number };

const globalStore = globalThis as typeof globalThis & {
  __ytLinkTickets?: Map<string, TicketRow>;
};

function ticketMap() {
  if (!globalStore.__ytLinkTickets) {
    globalStore.__ytLinkTickets = new Map();
  }
  return globalStore.__ytLinkTickets;
}

export function getYoutubeOAuthConfig() {
  const config = useRuntimeConfig();
  const clientId = String(
    config.youtube_oauth_client_id || process.env.YOUTUBE_OAUTH_CLIENT_ID || ""
  ).trim();
  const clientSecret = String(
    config.youtube_oauth_client_secret ||
      process.env.YOUTUBE_OAUTH_CLIENT_SECRET ||
      ""
  ).trim();
  const apiKey = String(config.youtube_api_key || "").trim();

  return { clientId, clientSecret, apiKey };
}

export function youtubeOAuthRedirectUri(event: Parameters<typeof getRequestURL>[0]) {
  const url = getRequestURL(event);
  return `${url.origin}/api/youtube/oauth/callback`;
}

/**
 * İstenen OAuth kapsamları. Varsayılan yalnızca okuma.
 * Bölüm (chapter) otomasyonu açıkken (YOUTUBE_CHAPTERS=1) açıklama yazmak için force-ssl eklenir.
 * force-ssl "kısıtlı" bir kapsamdır: Google Cloud projesinde eklenmeli ve (test modunda) kullanıcı
 * test kullanıcısı olarak tanımlanmalıdır.
 */
export function youtubeScopes(write = process.env.YOUTUBE_CHAPTERS === "1"): string {
  const scopes = ["https://www.googleapis.com/auth/youtube.readonly"];
  if (write) scopes.push("https://www.googleapis.com/auth/youtube.force-ssl");
  return scopes.join(" ");
}

export function buildGoogleAuthUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
  /** Yazma (force-ssl) kapsamı da istensin mi. Verilmezse YOUTUBE_CHAPTERS bayrağına bakılır. */
  write?: boolean;
}) {
  const params = new URLSearchParams({
    client_id: opts.clientId,
    redirect_uri: opts.redirectUri,
    response_type: "code",
    scope: youtubeScopes(opts.write),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state: opts.state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function encodeOAuthState(uid: string) {
  const payload = {
    uid,
    n: randomBytes(8).toString("hex"),
    t: Date.now(),
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeOAuthState(raw: string): { uid: string } | null {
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

export async function exchangeYoutubeCode(opts: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}) {
  const body = new URLSearchParams({
    code: opts.code,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    redirect_uri: opts.redirectUri,
    grant_type: "authorization_code",
  });
  return await $fetch<{
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    token_type: string;
  }>("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}

export async function fetchMineYoutubeChannel(accessToken: string) {
  const data = await $fetch<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: { medium?: { url?: string }; high?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
        hiddenSubscriberCount?: boolean;
      };
    }>;
  }>("https://www.googleapis.com/youtube/v3/channels", {
    query: {
      part: "snippet,statistics",
      mine: "true",
    },
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const item = data.items?.[0];
  if (!item?.id) return null;

  return {
    channelId: item.id,
    title: String(item.snippet?.title || "YouTube").trim(),
    customUrl: item.snippet?.customUrl
      ? String(item.snippet.customUrl)
      : null,
    thumb:
      item.snippet?.thumbnails?.high?.url ||
      item.snippet?.thumbnails?.medium?.url ||
      null,
    subscriberCount: item.statistics?.hiddenSubscriberCount
      ? null
      : item.statistics?.subscriberCount || null,
    viewCount: item.statistics?.viewCount || null,
    videoCount: item.statistics?.videoCount || null,
  };
}

export function createYoutubeLinkTicket(data: YoutubeLinkTicket) {
  const id = randomBytes(18).toString("hex");
  ticketMap().set(id, { ...data, expires: Date.now() + 5 * 60 * 1000 });
  return id;
}

export function consumeYoutubeLinkTicket(id: string): YoutubeLinkTicket | null {
  const map = ticketMap();
  const row = map.get(id);
  map.delete(id);
  if (!row) return null;
  if (row.expires < Date.now()) return null;
  const { expires: _e, ...data } = row;
  return data;
}

export async function refreshYoutubeAccessToken(opts: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}) {
  const body = new URLSearchParams({
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
    refresh_token: opts.refreshToken,
    grant_type: "refresh_token",
  });
  return await $fetch<{
    access_token: string;
    expires_in: number;
  }>("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
}
