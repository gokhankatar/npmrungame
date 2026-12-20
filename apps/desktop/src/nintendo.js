"use strict";
/**
 * Nintendo Account (ZNEJ) play history — yerel okuma.
 * Referans: robtme/nintendo-go (Apache-2.0). Coral / f-token yok.
 * Session token yalnızca Connector diskinde (DPAPI) saklanır; sunucuya gönderilmez.
 */
const { createHash, randomBytes } = require("node:crypto");

const CLIENT_ID = "5c38e31cd085304b";
const REDIRECT_URI = `npf${CLIENT_ID}://auth`;
const ACCOUNTS_URL = "https://accounts.nintendo.com";
const APP_URL = "https://app-api.znej.nintendo.com";
const USER_AGENT = "com.nintendo.znej/3.0.3 (iOS/26.0.1)";
/** ZNEJ: Gentry-Locale zorunlu; tr-TR gibi desteklenmeyen değer 400 döndürür */
const DEFAULT_LOCALE = "en-US";

function b64url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/** PKCE + authorize URL (tarayıcıda açılır) */
function createLoginRequest() {
  const state = b64url(randomBytes(36));
  const verifier = b64url(randomBytes(32));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: "session_token_code",
    scope: "openid user user.mii user.email user.links[].id",
    session_token_code_challenge: challenge,
    session_token_code_challenge_method: "S256",
    state,
    theme: "login_form",
  });
  return {
    url: `${ACCOUNTS_URL}/connect/1.0.0/authorize?${params}`,
    verifier,
    state,
  };
}

/**
 * npf…://auth#session_token_code=…&state=… (fragment)
 * Dönüş: { code, state } | null
 */
function parseNintendoCallback(raw) {
  let u;
  try {
    u = new URL(String(raw || "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== `npf${CLIENT_ID}:`) return null;
  const frag = new URLSearchParams((u.hash || "").replace(/^#/, ""));
  const code = String(frag.get("session_token_code") || "").trim();
  const state = String(frag.get("state") || "").trim();
  if (!code) return null;
  return { code, state };
}

function nintendoHeaders(extra = {}) {
  return {
    "User-Agent": USER_AGENT,
    Accept: "application/json",
    ...extra,
  };
}

async function exchangeSessionTokenCode(code, verifier) {
  const body = new URLSearchParams({
    client_id: CLIENT_ID,
    session_token_code: code,
    session_token_code_verifier: verifier,
  });
  const res = await fetch(`${ACCOUNTS_URL}/connect/1.0.0/api/session_token`, {
    method: "POST",
    headers: nintendoHeaders({
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Platform": "Android",
      "X-ProductVersion": "2.5.0",
    }),
    body: body.toString(),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    throw new Error(json.error_description || json.error || `Nintendo oturum ${res.status}`);
  }
  const sessionToken = typeof json.session_token === "string" ? json.session_token : "";
  if (!sessionToken) throw new Error("Nintendo oturum belirteci alınamadı");
  return sessionToken;
}

async function deriveAccessToken(sessionToken) {
  const res = await fetch(`${ACCOUNTS_URL}/connect/1.0.0/api/token`, {
    method: "POST",
    headers: nintendoHeaders({ "Content-Type": "application/json; charset=utf-8" }),
    body: JSON.stringify({
      client_id: CLIENT_ID,
      session_token: sessionToken,
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer-session-token",
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {}
  if (!res.ok) {
    throw new Error(json.error_description || json.error || `Nintendo erişim ${res.status}`);
  }
  const accessToken = typeof json.access_token === "string" ? json.access_token : "";
  const idToken = typeof json.id_token === "string" ? json.id_token : "";
  if (!accessToken) throw new Error("Nintendo erişim belirteci alınamadı");
  return {
    accessToken,
    idToken,
    expiresIn: Number(json.expires_in) || 900,
  };
}

async function requestPlayHistories(bearer, locale) {
  const res = await fetch(`${APP_URL}/api/v2.0/users/me/play_histories`, {
    method: "GET",
    headers: nintendoHeaders({
      Authorization: `Bearer ${bearer}`,
      // nintendo-go: yoksa API 400; isim Go ile aynı
      "Gentry-Locale": locale,
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {}
  return { res, text, json };
}

/**
 * Play history. hiddenTitleList bilinçli olarak atılır.
 * Dönüş: { playHistories, recentPlayHistories }
 */
async function fetchPlayHistories(sessionToken, { locale = DEFAULT_LOCALE } = {}) {
  const tok = await deriveAccessToken(sessionToken);
  const locales = [...new Set([locale || DEFAULT_LOCALE, "en-US", "en-GB", "ja-JP"])];
  // access + id_token (nintendo-go: id_token yedek; bazı hesaplarda tersi gerekir)
  const bearers = [tok.accessToken, tok.idToken].filter(Boolean);

  let lastStatus = 0;
  let lastBody = "";
  for (const loc of locales) {
    for (const bearer of bearers) {
      const { res, text, json } = await requestPlayHistories(bearer, loc);
      lastStatus = res.status;
      lastBody = String(text || "").slice(0, 160);
      if (!res.ok) continue;
      if (!Array.isArray(json.playHistories)) {
        throw new Error("Nintendo geçmişi beklenmeyen biçimde");
      }
      return {
        playHistories: json.playHistories,
        recentPlayHistories: Array.isArray(json.recentPlayHistories)
          ? json.recentPlayHistories
          : [],
      };
    }
  }

  if (lastStatus === 401 || lastStatus === 403) {
    throw new Error("Nintendo oturumu geçersiz. Yeniden giriş yap.");
  }
  throw new Error(
    lastStatus
      ? `Nintendo geçmişi ${lastStatus}${lastBody ? `: ${lastBody}` : ""}`
      : "Nintendo geçmişi alınamadı"
  );
}

/** Eski tek-Epic connector.json → çok platform şeması */
function migrateConnectorConfig(j) {
  if (!j || typeof j !== "object") return null;
  if (j.platforms && typeof j.platforms === "object") {
    return {
      autoStart: j.autoStart !== false,
      active: j.active === "nintendo" || j.active === "epic" ? j.active : null,
      platforms: j.platforms,
    };
  }
  // Eski: { server, tokenEnc, deviceId, lastSyncAtMs, ... }
  if (j.server && j.tokenEnc) {
    return {
      autoStart: j.autoStart !== false,
      active: "epic",
      platforms: {
        epic: {
          server: j.server,
          tokenEnc: j.tokenEnc,
          deviceId: j.deviceId || "",
          lastSyncAtMs: j.lastSyncAtMs || 0,
          lastCount: j.lastCount || 0,
          lastError: j.lastError || "",
        },
      },
    };
  }
  return null;
}

module.exports = {
  CLIENT_ID,
  REDIRECT_URI,
  ACCOUNTS_URL,
  APP_URL,
  USER_AGENT,
  DEFAULT_LOCALE,
  createLoginRequest,
  parseNintendoCallback,
  exchangeSessionTokenCode,
  deriveAccessToken,
  fetchPlayHistories,
  migrateConnectorConfig,
};
