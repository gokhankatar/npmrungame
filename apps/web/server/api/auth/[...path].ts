import type { H3Event } from "h3";
import type { DeviceRow, SessionGrant } from "../../../../../packages/shared/src/session";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { sendRegisterCode, sendResetLink } from "../../utils/modules/auth/authMail";
import {
  assertSameSite, clearSession, deviceOf, finishSignIn, requireUser, sessionToken, siteOrigin, writeSession, type SignedIn,
} from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

type Body = Record<string, unknown>;
type Route = (event: H3Event, body: Body) => Promise<unknown>;

/** Alanları api denetler; tarayıcının yolladığı adres ve cihaz bilgisi gerçeğiyle ezilir */
const post = <T>(event: H3Event, path: string, body: Body = {}) => apiFetch<T>(`/internal/auth/${path}`, { method: "POST", body: { ...body, ...deviceOf(event) } });
const signIn = (path: string): Route => async (event, body) => finishSignIn(event, await post<SignedIn>(event, path, body));
const mine = async (event: H3Event) => `/internal/auth/${encodeURIComponent(await requireUser(event))}`;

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
  "POST login": signIn("login"),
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
  "POST reset": (event, body) => post(event, "reset", body),
  "POST password": async (event, { current, next }) => {
    const base = await mine(event);
    await apiFetch(`${base}/password`, { method: "POST", body: { sid: sidOf(event), current, next } });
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
