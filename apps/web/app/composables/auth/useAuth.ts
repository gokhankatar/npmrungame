import { AuthError, type LoginVerify } from "~/data/session";
import { loginThroughBrowser } from "~/utils/desktop/browserLogin";
import { desktopApp } from "~/utils/desktop/desktopApp";
import { isStrongPassword } from "~/utils/auth/passwordPolicy";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(email: string) {
  return EMAIL_RE.test(email.trim());
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

/** Sunucunun hata kodu → ekrandaki cümle */
export function authErrorMessage(code?: string, fallback = tt("Bir hata oluştu")) {
  switch (code) {
    case "email_taken":
      return tt("Bu email zaten kullanılıyor");
    case "weak_password":
      return tt("Şifre çok zayıf: en az 8 karakter, 1 büyük harf ve 1 özel karakter kullan");
    case "bad_email":
      return tt("Geçersiz email adresi");
    case "bad_credentials":
      return tt("Email veya şifre hatalı");
    case "too_many":
      return tt("Çok fazla deneme. Lütfen daha sonra tekrar deneyin");
    case "wait":
      return tt("Az önce kod gönderdik. Yenisi için biraz bekle.");
    case "bad_code":
      return tt("Kod hatalı.");
    case "code_expired":
      return tt("Kodun süresi doldu. Yeni kod iste.");
    case "bad_ticket":
      return tt("Email doğrulamasının süresi doldu. Yeni kod iste.");
    case "banned":
      return tt("Bu hesap yönetici tarafından kapatıldı");
    case "no_password":
      return tt("Bu hesapta şifre yok; Google ile giriş yapılıyor.");
    case "email_not_verified":
      return tt("Google hesabının emaili doğrulanmamış.");
    case "unauthorized":
      return tt("Oturum bulunamadı. Tekrar giriş yap.");
    case "network":
      return tt("Sunucuya ulaşılamadı. İnternetini kontrol edip yeniden dene.");
    case "timeout":
      return tt("Giriş tamamlanmadı. Yeniden dene.");
    case "cancelled":
      return "";
    default:
      return fallback;
  }
}

/** /auth/login?google=… : Google'dan dönüşte giriş yapılamadıysa */
export const googleErrorMessage = (code: unknown) =>
  code ? authErrorMessage(String(code) === "expired" ? "timeout" : String(code), tt("Google ile giriş başarısız")) : "";

export function useAuth() {
  const { $auth } = useNuxtApp();
  const { uid: readyUid } = useAuthReady();

  const pending = ref(false);
  const pendingGoogle = ref(false);
  const error = ref("");

  async function run<T>(job: () => Promise<T>, o: { busy?: Ref<boolean>; fallback?: string; say?: (code: string) => string | undefined } = {}): Promise<T> {
    const busy = o.busy ?? pending;
    error.value = "";
    busy.value = true;
    try {
      return await job();
    } catch (e: any) {
      const code = String(e?.code || "");
      error.value = o.say?.(code) ?? authErrorMessage(code, o.fallback);
      throw e;
    } finally {
      busy.value = false;
    }
  }

  /** Profil okunup sayfa korumaları girişi görene kadar (plugins/2.auth.client.ts) */
  async function entered(user: { uid: string }) {
    for (let i = 0; readyUid.value !== user.uid && i < 250; i++) await new Promise((r) => setTimeout(r, 40));
  }
  function assertStrongPassword(password: string) {
    if (!isStrongPassword(password)) throw new AuthError("weak_password");
  }

  /** Kayıt formunda kolaylık; asıl denetim kayıt sırasında sunucuda */
  async function isEmailRegistered(email: string): Promise<boolean> {
    const normalized = normalizeEmail(email);
    if (!isValidEmailFormat(normalized)) return false;
    return $auth.ask<{ taken: boolean }>("email-check", { email: normalized }).then((r) => r.taken, () => false);
  }

  /** Kod istenirse oturum açılmaz, kod adımının bilgisi döner; giriş yapıldıysa null */
  const login = (email: string, password: string) =>
    run(
      async (): Promise<LoginVerify | null> => {
        const r = await $auth.login(normalizeEmail(email), password);
        if ("ticket" in r) return r;
        await entered(r);
        return null;
      },
      { fallback: tt("Giriş başarısız") }
    );
  const verifyLogin = (ticket: string, code: string) =>
    run(async () => entered(await $auth.verifyLogin(ticket, code.trim())), { fallback: tt("Giriş başarısız") });
  const resendLoginCode = (ticket: string) => run(() => $auth.ask<LoginVerify>("login/resend", { ticket }), { fallback: tt("Kod gönderilemedi.") });

  const sendRegisterCode = (email: string) =>
    run(() => $auth.ask("register/code", { email: normalizeEmail(email) }), { fallback: tt("Kod gönderilemedi.") });

  /** Kod doğruysa hesap açılır ve giriş yapılır */
  const register = (o: { email: string; password: string; username: string; code: string }) =>
    run(
      async () => {
        assertStrongPassword(o.password);
        const email = normalizeEmail(o.email);
        const { ticket } = await $auth.ask<{ ticket: string }>("register/check", { email, code: o.code });
        await entered(await $auth.register({ email, password: o.password, ticket, username: o.username.trim() }));
      },
      { fallback: tt("Kayıt tamamlanamadı.") }
    );

  /**
   * Tarayıcıda Google'ın sayfasına gidilir, giriş yapılmış olarak `next`e dönülür.
   * Masaüstü uygulamasında Google açılamaz; giriş bilgisayarın tarayıcısında yapılıp uygulamaya aktarılır.
   */
  const loginWithGoogle = (next: string) =>
    run(
      async () => {
        if (desktopApp()) {
          const { code, verifier } = await loginThroughBrowser();
          return entered(await $auth.finishDesktop(code, verifier));
        }
        window.location.href = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
        // Sayfa kapanıyor; geri tuşuyla dönülürse düğme yeniden açılır
        await new Promise((_, no) => window.addEventListener("pageshow", () => no(new AuthError("cancelled")), { once: true }));
      },
      { busy: pendingGoogle, fallback: tt("Google ile giriş başarısız") }
    );

  /** Kayıtlı olmayan email için de aynı cevap gelir */
  const sendPasswordReset = (email: string) =>
    run(() => $auth.ask("forgot", { email: normalizeEmail(email) }), { fallback: tt("Sıfırlama maili gönderilemedi") });

  const badLink = (code: string) => (code === "bad_code" ? tt("Bağlantı geçersiz, kullanılmış ya da süresi dolmuş. Yeni bir sıfırlama isteği gönder.") : undefined);
  const verifyResetCode = (token: string) => run(() => $auth.ask("reset/info", { token }), { say: badLink });
  const completePasswordReset = (token: string, password: string) =>
    run(
      async () => {
        assertStrongPassword(password);
        await $auth.ask("reset", { token, password });
      },
      { say: badLink, fallback: tt("Şifre güncellenemedi") }
    );

  /** Hesapta şifre var mı (yalnızca Google ile girilen hesaplarda yok) */
  const hasPasswordProvider = () => !!$auth.currentUser?.providers.includes("password");

  /** Öteki cihazların oturumu kapanır, bu cihazınki sürer */
  const changePassword = (current: string, next: string) =>
    run(
      async () => {
        assertStrongPassword(next);
        await $auth.authed("POST", "password", { current, next });
      },
      { fallback: tt("Şifre güncellenemedi"), say: (code) => (code === "bad_credentials" ? tt("Mevcut şifre hatalı") : undefined) }
    );

  return {
    pending,
    pendingGoogle,
    error,
    login,
    verifyLogin,
    resendLoginCode,
    sendRegisterCode,
    register,
    loginWithGoogle,
    sendPasswordReset,
    verifyResetCode,
    completePasswordReset,
    isEmailRegistered,
    hasPasswordProvider,
    changePassword,
  };
}
