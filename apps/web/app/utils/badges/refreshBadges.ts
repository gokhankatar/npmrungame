import { doc, getDoc } from "~/data/docs";
import store from "~/store/store";

/** Puan ya da öneri gönderilince rozeti bekletmeden hesaplatır; kutlama penceresi store'daki değişimi görür */
export async function refreshMyBadges() {
  const { $auth, $db } = useNuxtApp();
  const _store = store();
  const uid = String(_store.user?.uid || "");
  const token = await $auth?.currentUser?.getIdToken?.().catch(() => null);
  if (!uid || !token) return;
  try {
    await $fetch("/api/badges/me", { method: "POST", query: { fresh: 1 }, headers: { Authorization: `Bearer ${token}` } });
    const d = (await getDoc(doc($db, "registered_users", uid))).data() || {};
    if (_store.user?.uid === uid) {
      _store.setUser({ ..._store.user, badges: d.badges || {}, badgeXp: d.badgeXp, badgeLevel: d.badgeLevel, badgesUpdatedAtMs: d.badgesUpdatedAtMs });
    }
  } catch {
    /* sonraki rozet turunda verilir */
  }
}
