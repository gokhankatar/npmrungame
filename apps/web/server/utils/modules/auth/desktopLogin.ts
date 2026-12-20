import { createHash, createSign, randomBytes, timingSafeEqual } from "node:crypto";
import { cacheDel, cacheGet, cacheSet, cacheSetNx } from "../../infra/cache";
import { adminConfig } from "../../infra/firestoreAdmin";

/**
 * Tarayıcıdaki oturumu masaüstü uygulamasına aktarma (PKCE benzeri).
 * Kod 2 dakika geçerli, tek kullanımlık ve yalnızca isteği başlatan uygulamanın elindeki sırla çözülür.
 */
const TTL_SEC = 120;
const key = (code: string) => `desktop-login:${createHash("sha256").update(code).digest("hex")}`;

export async function startDesktopLogin(uid: string, challenge: string): Promise<string> {
  const code = randomBytes(32).toString("base64url");
  await cacheSet(key(code), { uid, challenge }, TTL_SEC);
  return code;
}

/** Kod ya da sır tutmuyorsa null */
export async function finishDesktopLogin(code: string, verifier: string): Promise<string | null> {
  const k = key(code);
  const row = await cacheGet<{ uid: string; challenge: string }>(k);
  // Aynı anda iki istek gelirse yalnızca biri geçer
  if (!row || !(await cacheSetNx(`${k}:used`, TTL_SEC))) return null;
  await cacheDel(k);
  const got = createHash("sha256").update(verifier).digest();
  const want = Buffer.from(row.challenge, "base64url");
  return got.length === want.length && timingSafeEqual(got, want) ? row.uid : null;
}

/** Firebase'in kabul ettiği giriş jetonu. Giriş kendi sistemimize taşınınca bu da değişecek */
export function firebaseCustomToken(uid: string): string {
  const { clientEmail, privateKey } = adminConfig();
  if (!clientEmail || !privateKey) throw createError({ statusCode: 503, statusMessage: "admin_not_configured" });
  const now = Math.floor(Date.now() / 1000);
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: clientEmail,
    sub: clientEmail,
    aud: "https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit",
    uid,
    iat: now,
    exp: now + 300,
  })}`;
  return `${unsigned}.${createSign("RSA-SHA256").update(unsigned).sign(privateKey).toString("base64url")}`;
}
