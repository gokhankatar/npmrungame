import { desktopApp } from "~/utils/desktop/desktopApp";

const WAIT_MS = 5 * 60_000;
const b64url = (b: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/**
 * Google, uygulama içindeki pencerelerde girişe izin vermez; giriş bilgisayarın tarayıcısında yapılır.
 * Uygulama rastgele bir sır tutar, tarayıcıya yalnızca özetini yollar. Tarayıcıdan dönen kod o sır olmadan işe yaramaz.
 * Dönen değer Firebase'e verilecek tek kullanımlık giriş jetonudur.
 */
export async function loginThroughBrowser(): Promise<string> {
  const app = desktopApp()!;
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  let off = () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const code = await new Promise<string>((resolve, reject) => {
      off = app.onLoginCode(resolve);
      timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "auth/popup-closed-by-user" })), WAIT_MS);
      void app.browserLogin(challenge);
    });
    return (await $fetch<{ token: string }>("/api/auth/desktop/finish", { method: "POST", body: { code, verifier } })).token;
  } finally {
    off();
    clearTimeout(timer);
  }
}
