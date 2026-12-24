/**
 * Oturum (sitenin sunucu tarafı). Asıl iş apps/api'de; burada çerez yönetilir ve gelen jeton sorulur.
 * Uzun ömürlü anahtar yalnızca HttpOnly çerezdedir (sayfadaki kod okuyamaz); sayfa 10 dakikalık jetonla çalışır.
 */
import { createHash, randomBytes } from "node:crypto";
import type { H3Event } from "h3";
import type { SessionGrant } from "../../../../../../packages/shared/src/session";
import { apiFetch } from "../../integrations/api/apiClient";
import { docCommit, DocError } from "../../infra/docStore";

const COOKIE = "nrg_session";
/** Sayfanın okuyabildiği işaret: oturum yoksa açılışta boşuna sorulmaz (içinde bilgi yok) */
const HINT = "nrg_in";
const MAX_AGE = 60 * 24 * 60 * 60;
/** Tarayıcının kalıcı cihaz numarası: tanınan cihazdan girişte kod istenmez (içinde bilgi yok, yalnızca rastgele) */
const DEVICE = "nrg_dev";
const DEVICE_AGE = 400 * 24 * 60 * 60;

export type Account = { uid: string; email: string | null };
export type SignedIn = { token: string; grant: SessionGrant };

const isLocal = (host: string) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
const hostOf = (event: H3Event) => String(getHeader(event, "host") || "");
/** Postadaki ve Google'a giden adres: gelen Host başlığına güvenilmez */
export const siteOrigin = (event: H3Event) => (isLocal(hostOf(event)) ? `http://${hostOf(event)}` : String(useRuntimeConfig(event).public.siteUrl));

export const deviceOf = (event: H3Event) => ({
  ip: getRequestIP(event, { xForwardedFor: true }) || "",
  userAgent: String(getHeader(event, "user-agent") || "").slice(0, 400),
});

/** Api'ye giden cihaz bilgisi + cihaz numarası (yoksa bu yanıtla tarayıcıya verilir) */
export function authDevice(event: H3Event) {
  let deviceId = getCookie(event, DEVICE) || "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(deviceId)) deviceId = randomBytes(32).toString("base64url");
  setCookie(event, DEVICE, deviceId, { sameSite: "lax", secure: !isLocal(hostOf(event)), maxAge: DEVICE_AGE, httpOnly: true, path: "/api/auth" });
  return { ...deviceOf(event), deviceId };
}

/** Başka sitenin sayfası bizim adımıza giriş/çıkış yaptıramasın */
export function assertSameSite(event: H3Event) {
  const origin = getHeader(event, "origin");
  if (!origin) return;
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {
    /* "null" */
  }
  if (host !== hostOf(event)) throw createError({ statusCode: 403, statusMessage: "bad_origin" });
}

const cookieBase = (event: H3Event) => ({ sameSite: "lax" as const, secure: !isLocal(hostOf(event)), maxAge: MAX_AGE });
export function writeSession(event: H3Event, token: string) {
  setCookie(event, COOKIE, token, { ...cookieBase(event), httpOnly: true, path: "/api/auth" });
  setCookie(event, HINT, "1", { ...cookieBase(event), path: "/" });
}
export function clearSession(event: H3Event) {
  deleteCookie(event, COOKIE, { path: "/api/auth" });
  deleteCookie(event, HINT, { path: "/" });
}
export const sessionToken = (event: H3Event) => getCookie(event, COOKIE) || "";

/** Girişte: profil belgesi yoksa açılır, varsa son giriş yazılır. username yalnızca yeni kayıtta kullanılır */
async function touchProfile({ user }: SessionGrant, username?: string) {
  const now = new Date(), path = `registered_users/${user.uid}`;
  const seen = { lastLoginAt: now, updatedAt: now };
  try {
    await docCommit([{ type: "set", path, data: seen, mustExist: true }]);
  } catch (e) {
    if (!(e instanceof DocError) || e.status !== 404) throw e;
    const name = (username || user.displayName || user.email?.split("@")[0] || "oyuncu").trim().slice(0, 60);
    const data = { uid: user.uid, username: name, role: "user", createdAt: now, ...seen, ...(user.displayName ? { displayName: user.displayName } : {}), ...(user.photoURL ? { photoURL: user.photoURL } : {}) };
    await docCommit([{ type: "set", path, data, mustNotExist: true }]).catch((err) => {
      if (!(err instanceof DocError) || err.status !== 409) throw err;
    });
  }
}

export async function finishSignIn(event: H3Event, { token, grant }: SignedIn, username?: string): Promise<SessionGrant> {
  await touchProfile(grant, username);
  writeSession(event, token);
  return grant;
}

/** Aynı jeton art arda sorulmasın; kapatılan oturum en geç bu sürede burada da düşer */
const REMEMBER_MS = 15_000;
const known = new Map<string, { account: Account; until: number }>();

/** Jetonun sahibi; jeton yoksa ya da geçersizse null */
export async function accountOf(event: H3Event): Promise<Account | null> {
  const accessToken = /^Bearer (\S+)$/i.exec(String(getHeader(event, "authorization") || ""))?.[1];
  if (!accessToken) return null;
  const key = createHash("sha256").update(accessToken).digest("base64url");
  const hit = known.get(key);
  if (hit && hit.until > Date.now()) return hit.account;
  known.delete(key);
  try {
    const { uid, email } = await apiFetch<Account>("/internal/auth/verify", { method: "POST", body: { accessToken } });
    if (known.size > 5_000) known.clear();
    known.set(key, { account: { uid, email }, until: Date.now() + REMEMBER_MS });
    return { uid, email };
  } catch (e: any) {
    if (e?.statusCode === 401 || e?.statusCode === 400) return null;
    throw e;
  }
}

export async function requireAccount(event: H3Event): Promise<Account> {
  setHeader(event, "cache-control", "private, no-store");
  const account = await accountOf(event);
  if (!account) throw createError({ statusCode: 401, statusMessage: "unauthorized" });
  return account;
}
export const requireUser = async (event: H3Event) => (await requireAccount(event)).uid;
