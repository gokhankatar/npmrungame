import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { isPlayerBanned } from "~/composables/admin/purgePlayerAccount";
import store from "~/store/store";
import { isAbortError } from "~/utils/common/isAbortError";
import { loadProfile } from "~/utils/auth/profileLoader";
import { loadPrivateProfile } from "~/utils/auth/privateProfile";

export default defineNuxtPlugin(() => {
  if (!import.meta.client) return;

  const { markReady } = useAuthReady();
  let started = false;

  const initAuth = () => {
    try {
      const { $auth, $firestore } = useNuxtApp();
      const _store = store();

      if (!$auth) {
        setTimeout(initAuth, 100);
        return;
      }

      // HMR / çift plugin koşusunda listener çoğalmasın
      if (started) return;
      started = true;

      onAuthStateChanged($auth, async (user) => {
        if (!user) {
          _store.clearUser();
          markReady(null);
          return;
        }

        const basic = {
          uid: user.uid,
          email: user.email,
          emailVerified: user.emailVerified,
        };
        if (!$firestore) {
          _store.setUser(basic);
          markReady(user.uid);
          return;
        }

        const { status } = await loadProfile({
          basic,
          read: async () => {
            if (await isPlayerBanned($firestore, user.uid, user.email)) return "banned";
            const [snap, priv] = await Promise.all([
              getDoc(doc($firestore, "registered_users", user.uid)),
              loadPrivateProfile(user),
            ]);
            return snap.exists() ? { ...basic, ...snap.data(), ...priv } : basic;
          },
          current: () => _store.user as Record<string, unknown> | null,
          stillSignedIn: () => $auth.currentUser?.uid === user.uid,
          apply: (u) => _store.setUser(u),
          onBanned: async () => {
            await signOut($auth);
            _store.clearUser();
            markReady(null);
          },
          onError: (error) => {
            // Firestore stream abort (HMR / navigasyon / adblock) — gürültü değil
            if (!isAbortError(error)) console.error("Error fetching user data:", error);
          },
        });
        if (status === "ok" || status === "fallback") markReady(user.uid);
      });
    } catch (error) {
      console.error("Auth plugin error:", error);
      markReady(null);
    }
  };

  initAuth();
});
