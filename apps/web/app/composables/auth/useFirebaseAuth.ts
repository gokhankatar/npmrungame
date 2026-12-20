import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  signInWithPopup,
  signOut,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  confirmPasswordReset,
  verifyPasswordResetCode,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { isPlayerBanned } from "~/composables/admin/purgePlayerAccount";
import store from "~/store/store";
import { loginThroughBrowser } from "~/utils/desktop/browserLogin";
import { desktopApp } from "~/utils/desktop/desktopApp";
import { loadPrivateProfile, savePrivateProfile } from "~/utils/auth/privateProfile";
import { isStrongPassword } from "~/utils/auth/passwordPolicy";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(email: string) {
  return EMAIL_RE.test(email.trim());
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

const firebaseErrorMessage = (code?: string, fallback = tt("Bir hata oluştu")) => {
  switch (code) {
    case "auth/email-already-in-use":
      return tt("Bu email zaten kullanılıyor");
    case "auth/weak-password":
      return tt("Şifre çok zayıf: en az 8 karakter, 1 büyük harf ve 1 özel karakter kullan");
    case "auth/invalid-email":
      return tt("Geçersiz email adresi");
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return tt("Email veya şifre hatalı");
    case "auth/too-many-requests":
      return tt("Çok fazla deneme. Lütfen daha sonra tekrar deneyin");
    case "auth/popup-closed-by-user":
      return tt("Giriş penceresi kapatıldı");
    case "auth/popup-blocked":
      return tt("Popup engellendi. Tarayıcı ayarlarını kontrol edin");
    case "auth/user-disabled":
      return fallback !== "Bir hata oluştu"
        ? fallback
        : tt("Bu hesap yönetici tarafından kapatıldı");
    case "auth/operation-not-allowed":
      return tt("Bu giriş yöntemi etkin değil");
    case "auth/unauthorized-domain":
      return tt("Bu domain için giriş yetkilendirilmemiş");
    case "auth/expired-action-code":
      return tt("Bağlantının süresi dolmuş. Yeni bir sıfırlama isteği gönder");
    case "auth/invalid-action-code":
      return tt("Bağlantı geçersiz veya daha önce kullanılmış");
    case "auth/missing-email":
      return tt("Email adresi gerekli");
    default:
      return fallback;
  }
};

const extractNameFromEmail = (email: string) => email.split("@")[0] || tt("oyuncu");

export function useFirebaseAuth() {
  const { $auth, $firestore } = useNuxtApp();
  const _store = store();

  const pending = ref(false);
  const pendingGoogle = ref(false);
  const error = ref("");

  /**
   * Soft pre-check: e-posta kullanımda mı (sunucudan).
   * Kaynak gerçekliği yine Auth `createUser` — bu sadece UX.
   */
  async function isEmailRegistered(email: string): Promise<boolean> {
    const normalized = normalizeEmail(email);
    if (!isValidEmailFormat(normalized)) return false;
    try {
      const r = await $fetch<{ taken: boolean }>("/api/auth/email-check", {
        method: "POST",
        body: { email: normalized },
      });
      return r.taken;
    } catch (e) {
      console.warn("[auth] email check failed", e);
      return false;
    }
  }

  /** Gizli alanlar anlık okunamazsa giriş durmasın; 2.auth.client arkada yeniden dener */
  const privateOf = (user: Parameters<typeof loadPrivateProfile>[0]) =>
    loadPrivateProfile(user).catch(() => ({}));

  function assertStrongPassword(password: string) {
    if (isStrongPassword(password)) return;
    throw Object.assign(new Error(tt("Şifre kuralları karşılamıyor")), { code: "auth/weak-password" });
  }

  async function assertNotBanned(uid: string, email?: string | null) {
    if (!$firestore) return;
    const banned = await isPlayerBanned($firestore, uid, email);
    if (!banned) return;
    await signOut($auth);
    const err = new Error(
      tt("Bu hesap yönetici tarafından kapatıldı. Giriş yapılamaz.")
    );
    (err as any).code = "auth/user-disabled";
    throw err;
  }

  async function login(email: string, password: string) {
    error.value = "";
    pending.value = true;
    try {
      const normalized = normalizeEmail(email);
      const { user } = await signInWithEmailAndPassword(
        $auth,
        normalized,
        password
      );
      await assertNotBanned(user.uid, user.email || normalized);

      const userDocRef = doc($firestore, "registered_users", user.uid);
      const [userDoc, priv] = await Promise.all([getDoc(userDocRef), privateOf(user)]);

      let userData: Record<string, any> = {
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
      };
      if (userDoc.exists()) userData = { ...userData, ...userDoc.data(), ...priv };

      try {
        await setDoc(
          userDocRef,
          { lastLoginAt: serverTimestamp(), updatedAt: serverTimestamp() },
          { merge: true }
        );
        userData = {
          ...userData,
          lastLoginAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      } catch {
        /* last login yazılamasa giriş devam etsin */
      }

      _store.setUser(userData);
      return userData;
    } catch (e: any) {
      error.value = firebaseErrorMessage(
        e?.code,
        e?.message || tt("Giriş başarısız")
      );
      throw e;
    } finally {
      pending.value = false;
    }
  }

  async function register(
    email: string,
    password: string,
    username: string,
    registerTicket?: string
  ) {
    error.value = "";
    pending.value = true;
    try {
      const normalized = normalizeEmail(email);
      assertStrongPassword(password);

      if (!registerTicket?.trim()) {
        const err = new Error(
          tt("Kayıt için önce email doğrulaması gerekli.")
        );
        (err as any).code = "auth/missing-verification";
        throw err;
      }

      // Sunucu ticket’ı tek kullanımlık tüket — kod doğrulanmadan hesap açılmaz
      try {
        await $fetch("/api/auth/consume-register-ticket", {
          method: "POST",
          body: { email: normalized, ticket: registerTicket.trim() },
        });
      } catch (e: any) {
        const msg =
          e?.data?.data?.message ||
          e?.data?.message ||
          e?.message ||
          tt("Email doğrulaması geçersiz.");
        error.value = ttServer(String(msg));
        throw e;
      }

      // Email banlıysa Auth hesabı açmadan önce engelle
      if ($firestore) {
        const emailBanned = await isPlayerBanned($firestore, "__none__", normalized);
        if (emailBanned) {
          const err = new Error(
            tt("Bu email ile kayıt kapatıldı. Farklı bir email kullan.")
          );
          (err as any).code = "auth/user-disabled";
          throw err;
        }
      }

      const { user } = await createUserWithEmailAndPassword(
        $auth,
        normalized,
        password
      );

      try {
        await assertNotBanned(user.uid, normalized);
      } catch (banErr) {
        throw banErr;
      }

      const finalUsername =
        username.trim() || extractNameFromEmail(normalized);

      const userData = {
        uid: user.uid,
        username: finalUsername,
        role: "user",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc($firestore, "registered_users", user.uid), userData);
      // E-postayı sunucu oturumdan alıp gizli kayda yazar; olmazsa bir sonraki açılışta eşitlenir
      await savePrivateProfile(user, {}).catch(() => {});
      const payload = { ...userData, email: normalized, emailVerified: user.emailVerified };
      _store.setUser(payload);
      return payload;
    } catch (e: any) {
      error.value = firebaseErrorMessage(e?.code, e?.message);
      throw e;
    } finally {
      pending.value = false;
    }
  }

  async function loginWithGoogle() {
    error.value = "";
    pendingGoogle.value = true;
    try {
      if (!$auth) {
        error.value = tt("Auth yüklenemedi. Sayfayı yenileyin.");
        throw new Error(error.value);
      }

      const provider = new GoogleAuthProvider();
      provider.addScope("profile");
      provider.addScope("email");

      // Masaüstü uygulamasında Google penceresi açılamaz; giriş tarayıcıda yapılıp aktarılır
      const { user } = desktopApp()
        ? await signInWithCustomToken($auth, await loginThroughBrowser())
        : await signInWithPopup($auth, provider);
      const email = normalizeEmail(user.email || "");
      await assertNotBanned(user.uid, email);

      const userDocRef = doc($firestore, "registered_users", user.uid);
      const [userDoc, priv] = await Promise.all([getDoc(userDocRef), privateOf(user)]);

      let userData: Record<string, any> = {
        uid: user.uid,
        email: user.email,
        emailVerified: user.emailVerified,
        displayName: user.displayName,
        photoURL: user.photoURL,
      };

      if (!userDoc.exists()) {
        const newUserData = {
          uid: user.uid,
          username:
            user.displayName || extractNameFromEmail(email || user.email || ""),
          displayName: user.displayName,
          photoURL: user.photoURL,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        };
        await setDoc(userDocRef, newUserData);
        await savePrivateProfile(user, {}).catch(() => {});
        userData = { ...userData, ...newUserData };
      } else {
        userData = { ...userData, ...userDoc.data(), ...priv, email: email || null };
        const loginPatch: Record<string, unknown> = {
          lastLoginAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userDocRef, loginPatch, { merge: true });
        userData = {
          ...userData,
          lastLoginAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }

      _store.setUser(userData);
      return userData;
    } catch (e: any) {
      error.value = firebaseErrorMessage(
        e?.code,
        e?.message || tt("Google ile giriş başarısız")
      );
      throw e;
    } finally {
      pendingGoogle.value = false;
    }
  }

  /**
   * Firebase email'e şifre sıfırlama linki gönderir.
   * Link varsayılan olarak Firebase action sayfasında açılır;
   * continueUrl ile işlem sonrası login'e döner.
   * (İsteğe bağlı: Console → Auth → Templates → Action URL =
   *  /auth/reset-password ile kendi sayfamızı kullanabilirsin.)
   */
  async function sendPasswordReset(email: string) {
    error.value = "";
    pending.value = true;
    try {
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "https://www.npmrungame.com";
      await sendPasswordResetEmail($auth, normalizeEmail(email), {
        url: `${origin}/auth/login`,
        handleCodeInApp: false,
      });
    } catch (e: any) {
      // Gizlilik: kayıtlı olmayan email için de aynı UX
      if (
        e?.code === "auth/user-not-found" ||
        e?.code === "auth/invalid-email"
      ) {
        if (e?.code === "auth/invalid-email") {
          error.value = firebaseErrorMessage(e.code);
          throw e;
        }
        return;
      }
      error.value = firebaseErrorMessage(
        e?.code,
        tt("Sıfırlama maili gönderilemedi")
      );
      throw e;
    } finally {
      pending.value = false;
    }
  }

  async function verifyResetCode(oobCode: string) {
    error.value = "";
    return verifyPasswordResetCode($auth, oobCode);
  }

  async function completePasswordReset(oobCode: string, newPassword: string) {
    error.value = "";
    pending.value = true;
    try {
      assertStrongPassword(newPassword);
      await confirmPasswordReset($auth, oobCode, newPassword);
    } catch (e: any) {
      error.value = firebaseErrorMessage(
        e?.code,
        tt("Şifre güncellenemedi")
      );
      throw e;
    } finally {
      pending.value = false;
    }
  }

  /** Hesapta email/şifre ile giriş tanımlı mı (Google-only hesaplarda yok) */
  function hasPasswordProvider() {
    const u = $auth?.currentUser;
    return !!u?.providerData?.some((p) => p.providerId === "password");
  }

  /**
   * Giriş yapmış kullanıcının şifresini değiştirir.
   * Önce mevcut şifreyle yeniden doğrular (reauthenticate), sonra günceller.
   */
  async function changePassword(currentPassword: string, newPassword: string) {
    error.value = "";
    pending.value = true;
    try {
      assertStrongPassword(newPassword);
      const u = $auth?.currentUser;
      if (!u || !u.email) {
        const err = new Error(tt("Oturum bulunamadı. Tekrar giriş yap."));
        (err as any).code = "auth/no-current-user";
        throw err;
      }
      const cred = EmailAuthProvider.credential(u.email, currentPassword);
      await reauthenticateWithCredential(u, cred);
      await updatePassword(u, newPassword);
    } catch (e: any) {
      const code = e?.code as string | undefined;
      if (
        code === "auth/wrong-password" ||
        code === "auth/invalid-credential"
      ) {
        error.value = tt("Mevcut şifre hatalı");
      } else if (code === "auth/requires-recent-login") {
        error.value = tt("Güvenlik için çıkış yapıp tekrar giriş yap, sonra dene");
      } else {
        error.value = firebaseErrorMessage(
          code,
          e?.message || tt("Şifre güncellenemedi")
        );
      }
      throw e;
    } finally {
      pending.value = false;
    }
  }

  return {
    pending,
    pendingGoogle,
    error,
    login,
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
