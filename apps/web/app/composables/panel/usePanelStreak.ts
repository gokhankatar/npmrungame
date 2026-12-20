import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import store from "~/store/store";

function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function yesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
}

/**
 * Panel ziyaretinde streak güncelle.
 * Aynı gün tekrar çağrı harmless.
 */
export function usePanelStreak() {
  const { $firestore } = useNuxtApp();
  const _store = store();
  const touched = ref(false);

  const streakDays = computed(() =>
    Math.max(0, Number(_store.user?.panelStreakDays || 0) || 0)
  );

  async function touchPanelVisit() {
    const uid = _store.user?.uid;
    if (!uid || !$firestore || touched.value) return;
    touched.value = true;

    const today = dayKey();
    const last = String(_store.user?.panelLastVisitDay || "").trim();
    if (last === today) return;

    let next = 1;
    if (last === yesterdayKey()) {
      next = Math.max(1, Number(_store.user?.panelStreakDays || 0) + 1);
    }

    try {
      await updateDoc(doc($firestore, "registered_users", uid), {
        panelLastVisitDay: today,
        panelStreakDays: next,
        panelLastVisitAt: serverTimestamp(),
      });
      _store.setUser({
        ..._store.user,
        panelLastVisitDay: today,
        panelStreakDays: next,
      });
    } catch (e) {
      console.warn("[streak] touch failed", e);
    }
  }

  return { streakDays, touchPanelVisit };
}
