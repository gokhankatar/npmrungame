import { finishDesktopLogin, firebaseCustomToken } from "../../../utils/modules/auth/desktopLogin";

/** Uygulama: kod + sır → giriş jetonu */
export default defineEventHandler(async (event) => {
  const { code, verifier } = (await readBody<{ code?: unknown; verifier?: unknown }>(event)) || {};
  const ok = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
  const uid = ok(code) && ok(verifier) ? await finishDesktopLogin(code, verifier) : null;
  if (!uid) throw createError({ statusCode: 400, statusMessage: "bad_code" });
  setHeader(event, "Cache-Control", "no-store");
  return { token: firebaseCustomToken(uid) };
});
