import { onAuthStateChanged } from "firebase/auth";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";

/**
 * "Son görülme": giriş yapmış kullanıcı siteyi açtığında / sekmeye döndüğünde
 * registered_users/{uid}.lastSeenAt yazılır. lastLoginAt yalnızca girişte
 * değiştiği için oturumu açık kalan kullanıcılarda eski kalıyordu.
 * Yazım en fazla 10 dakikada bir (sekmeler arası localStorage ile).
 */
const EVERY_MS = 10 * 60 * 1000;
const KEY = "npmrungame.lastSeenWrite.";

export default defineNuxtPlugin(() => {
  if (!import.meta.client) return;
  const { $auth, $firestore } = useNuxtApp() as any;
  if (!$auth || !$firestore) return;

  let uid: string | null = null;

  const touch = async () => {
    if (!uid || document.visibilityState !== "visible") return;
    const k = KEY + uid;
    const last = Number(localStorage.getItem(k) || 0);
    if (Date.now() - last < EVERY_MS) return;
    localStorage.setItem(k, String(Date.now()));
    try {
      await updateDoc(doc($firestore, "registered_users", uid), {
        lastSeenAt: serverTimestamp(),
      });
    } catch {
      // doküman henüz yoksa / ağ hatası: bir sonraki denemede tekrar
      localStorage.removeItem(k);
    }
  };

  onAuthStateChanged($auth, (user: { uid: string } | null) => {
    uid = user?.uid || null;
    void touch();
  });
  document.addEventListener("visibilitychange", () => void touch());
  // Sekme uzun süre açık kalırsa da güncel kalsın
  setInterval(() => void touch(), EVERY_MS);
});
