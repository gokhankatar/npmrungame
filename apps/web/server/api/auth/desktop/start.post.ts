import { startDesktopLogin } from "../../../utils/modules/auth/desktopLogin";
import { rateLimit, requireUser } from "../../../utils/modules/connector/companionHttp";

/** Tarayıcıdaki oturum sahibi "uygulamada giriş yap" dedi → uygulamaya taşınacak tek kullanımlık kod */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`desktop-login:${uid}`, 10, 10 * 60_000);
  const { challenge } = (await readBody<{ challenge?: unknown }>(event)) || {};
  if (typeof challenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw createError({ statusCode: 400, statusMessage: "bad_challenge" });
  setHeader(event, "Cache-Control", "no-store");
  return { code: await startDesktopLogin(uid, challenge) };
});
