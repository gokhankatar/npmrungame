import { doc, getDoc } from "~/data/docs";
import store from "~/store/store";
import { loadProfile } from "~/utils/auth/profileLoader";
import { loadPrivateProfile } from "~/utils/auth/privateProfile";

/** Oturum belli olunca profil okunur; kapatılmış hesabın oturumunu sunucu zaten vermez */
export default defineNuxtPlugin(() => {
  const { $auth, $db } = useNuxtApp();
  const { markReady } = useAuthReady();
  const _store = store();

  $auth.onAuthStateChanged(async (user) => {
    if (!user) {
      _store.clearUser();
      markReady(null);
      return;
    }
    const basic = { uid: user.uid, email: user.email, emailVerified: user.emailVerified };
    const { status } = await loadProfile({
      basic,
      read: async () => {
        const [snap, priv] = await Promise.all([getDoc(doc($db, "registered_users", user.uid)), loadPrivateProfile(user)]);
        return snap.exists() ? { ...basic, ...snap.data(), ...priv } : basic;
      },
      current: () => _store.user as Record<string, unknown> | null,
      stillSignedIn: () => $auth.currentUser?.uid === user.uid,
      apply: (u) => _store.setUser(u),
      onError: (error) => console.error("Error fetching user data:", error),
    });
    if (status !== "stale") markReady(user.uid);
  });
});
