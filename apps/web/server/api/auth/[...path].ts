import type { H3Event } from "h3";
import type { DeviceRow, SessionGrant } from "../../../../../packages/shared/src/session";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { sendLoginCode, sendPasswordChanged, sendRegisterCode, sendResetLink } from "../../utils/modules/auth/authMail";
import { getUser } from "../../utils/modules/users/privateFields";
import {
  assertSameSite, authDevice, clearSession, deviceOf, finishSignIn, requireUser, sessionToken, siteOrigin, writeSession, type SignedIn,
} from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

type Body = Record<string, unknown>;
type Route = (event: H3Event, body: Body) => Promise<unknown>;

/** Alanları api denetler; tarayıcının yolladığı adres, cihaz bilgisi ve cihaz numarası gerçeğiyle ezilir */
const post = <T>(event: H3Event, path: string, body: Body = {}) => apiFetch<T>(`/internal/auth/${path}`, { method: "POST", body: { ...body, ...authDevice(event) } });
const signIn = (path: string): Route => async (event, body) => finishSignIn(event, await post<SignedIn>(event, path, body));
const mine = async (event: H3Event) => `/internal/auth/${encodeURIComponent(await requireUser(event))}`;
const mailFailed = (e: any) => console.error("[auth] password mail failed:", String(e?.message || e).slice(0, 160));

type Challenge = { ticket: string; code: string; email: string; ip: string; country: string; userAgent: string };
/** a***@gmail.com: kodun hangi adrese gittiği görünsün, adresin tamamı değil */
const maskEmail = (email: string) => email.replace(/^(.)(.*)(@.*)$/, (_m, a: string, b: string, c: string) => `${a}${b.length ? "•".repeat(Math.min(b.length, 6)) : ""}${c}`);
/** Kodu postayla yolla; tarayıcıya yalnızca bilet ve gizlenmiş adres gider */
async function mailLoginCode(event: H3Event, v: Challenge) {
  await sendLoginCode(v.email, { code: v.code, ip: v.ip, country: v.country, userAgent: v.userAgent, site: siteOrigin(event) });
  return { verify: { ticket: v.ticket, email: maskEmail(v.email) } };
}

/** Bu tarayıcının oturum numarası (jetonun içinde); imzayı requireUser doğruladı */
function sidOf(event: H3Event): string {
  const payload = String(getHeader(event, "authorization")).split(".")[1] || "";
  return String(JSON.parse(Buffer.from(payload, "base64url").toString()).sid || "");
}

const ROUTES: Record<string, Route> = {
  /** Sayfa açılışı ve jeton yenileme. Oturum yoksa null */
  "POST session": async (event): Promise<SessionGrant | null> => {
    const token = sessionToken(event);
    if (!token) return null;
    try {
      const grant = await post<SessionGrant>(event, "refresh", { token });
      writeSession(event, token);
      return grant;
    } catch (e: any) {
      if (![400, 401, 403].includes(e?.statusCode)) throw e;
      clearSession(event);
      return null;
    }
  },
  /** Şifre doğru ama cihaz/ülke tanınmıyorsa giriş açılmaz: kod postayla gider, tarayıcı kod adımına geçer */
  "POST login": async (event, body) => {
    const r = await post<SignedIn | { verify: Challenge }>(event, "login", body);
    return "verify" in r ? mailLoginCode(event, r.verify) : finishSignIn(event, r);
  },
  "POST login/verify": signIn("login/verify"),
  "POST login/resend": async (event, { ticket }) => (await mailLoginCode(event, await post<Challenge>(event, "login/resend", { ticket }))).verify,
  "POST legacy": signIn("legacy"),
  "POST desktop/finish": signIn("handoff/finish"),
  "POST logout": async (event) => {
    const token = sessionToken(event);
    clearSession(event);
    if (token) await apiFetch("/internal/auth/logout", { method: "POST", body: { token } }).catch((e) => e?.statusCode === 400 || Promise.reject(e));
  },
  "POST register/code": async (event, { email }) => {
    const { code } = await post<{ code: string }>(event, "register/code", { email });
    await sendRegisterCode(String(email).trim(), code);
  },
  "POST register/check": (event, body) => post(event, "register/check", body),
  "POST register": async (event, { username, ...body }) => finishSignIn(event, await post<SignedIn>(event, "register", body), String(username || "")),
  /** Kayıt formu yazarken: adres kullanımda mı (yalnızca kolaylık; asıl denetim kayıtta) */
  "POST email-check": async (event, { email }) => {
    rateLimit(`email-check:${deviceOf(event).ip}`, 20, 60_000);
    return apiFetch("/internal/users/by-email", { method: "POST", body: { email: String(email || "").trim().toLowerCase() } });
  },
  /** Adres kayıtlı olsun olmasın aynı cevap, aynı sürede */
  "POST forgot": async (event, { email }) => {
    const { token } = await post<{ token: string | null }>(event, "forgot", { email });
    // Anahtar # sonrasında: sunucu günlüklerine ve başka sitelere sızmaz
    if (token) void sendResetLink(String(email).trim(), `${siteOrigin(event)}/auth/reset-password#${token}`).catch((e) => console.error("[auth] reset mail failed:", String(e?.message || e).slice(0, 160)));
  },
  "POST reset/info": (event, body) => post(event, "reset/info", body),
  /** Bağlantı tek kullanımlık: adresi sıfırlamadan önce öğren, sonra "şifren değişti" postası */
  "POST reset": async (event, body) => {
    const info = await post<{ email: string }>(event, "reset/info", { token: body.token }).catch(() => null);
    await post(event, "reset", body);
    if (info?.email) void sendPasswordChanged(info.email, { how: "reset", site: siteOrigin(event), userAgent: deviceOf(event).userAgent }).catch(mailFailed);
  },
  "POST password": async (event, { current, next }) => {
    const uid = await requireUser(event);
    await apiFetch(`/internal/auth/${encodeURIComponent(uid)}/password`, { method: "POST", body: { sid: sidOf(event), current, next } });
    void getUser(uid)
      .then((u) => u?.email && sendPasswordChanged(String(u.email), { name: String(u.displayName || u.username || ""), how: "change", site: siteOrigin(event), userAgent: deviceOf(event).userAgent }))
      .catch(mailFailed);
  },
  "POST desktop/start": async (event, { challenge }) => apiFetch(`${await mine(event)}/handoff`, { method: "POST", body: { challenge } }),
  "GET devices": async (event) => {
    const base = await mine(event);
    return apiFetch<DeviceRow[]>(`${base}/devices?sid=${encodeURIComponent(sidOf(event))}`);
  },
  /** ?id= tek cihaz; yoksa hepsi (bu cihaz dahil) */
  "DELETE devices": async (event) => {
    const base = await mine(event), id = String(getQuery(event).id || "");
    await apiFetch(`${base}/devices${id ? `/${encodeURIComponent(id)}` : ""}`, { method: "DELETE" });
    if (!id) clearSession(event);
  },
};

/** /api/auth/… → api /v1/internal/auth/… (Google: google/start ve google/callback) */
export default defineEventHandler(async (event) => {
  const route = ROUTES[`${event.method} ${getRouterParam(event, "path") || ""}`];
  if (!route) throw createError({ statusCode: 404, statusMessage: "not_found" });
  setHeader(event, "cache-control", "private, no-store");
  if (event.method !== "GET") assertSameSite(event);
  const body = event.method === "POST" ? await readBody(event) : null;
  return (await route(event, body && typeof body === "object" ? body : {})) ?? (event.path.endsWith("/session") ? null : { ok: true });
});
