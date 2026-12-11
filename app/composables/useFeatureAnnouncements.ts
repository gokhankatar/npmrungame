import store from "~/store/store";
import {
  FEATURE_ANNOUNCEMENTS,
  markFeatureSeen,
  readSeenFeatureIds,
  type FeatureAnnouncement,
} from "~/utils/featureAnnouncements";

/** Shared state — panel layout tek popup */
const open = ref(false);
const current = ref<FeatureAnnouncement | null>(null);

export function useFeatureAnnouncements() {
  const _store = store();

  function resolveNext(): FeatureAnnouncement | null {
    const uid = String(_store.user?.uid || "").trim();
    if (!uid) return null;
    const seen = new Set(readSeenFeatureIds(uid));
    const user = (_store.user || null) as Record<string, unknown> | null;
    return (
      FEATURE_ANNOUNCEMENTS.find((a) => {
        if (seen.has(a.id)) return false;
        if (a.hideIf?.(user)) return false;
        return true;
      }) || null
    );
  }

  function dismiss() {
    const uid = String(_store.user?.uid || "").trim();
    const id = current.value?.id;
    if (uid && id) markFeatureSeen(uid, id);
    open.value = false;
    current.value = null;
  }

  function maybeShow() {
    if (!import.meta.client) return;
    const next = resolveNext();
    if (!next) {
      open.value = false;
      current.value = null;
      return;
    }
    current.value = next;
    open.value = true;
  }

  return {
    open,
    current,
    dismiss,
    maybeShow,
  };
}
