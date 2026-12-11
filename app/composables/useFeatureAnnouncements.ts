import { doc, getDoc } from "firebase/firestore";
import store from "~/store/store";
import { useAppLocale } from "~/composables/useAppLocale";
import { SITE_SETTINGS_COLLECTION } from "~/utils/managerOps";
import {
  FEATURE_ANNOUNCE_DOC,
  FEATURE_ANNOUNCEMENTS,
  markFeatureSeen,
  parseSiteFeatureAnnouncements,
  readSeenFeatureIds,
  type FeatureAnnouncementDisplay,
  type SiteFeatureAnnouncement,
} from "~/utils/featureAnnouncements";

/** Shared state — panel layout tek popup */
const open = ref(false);
const current = ref<FeatureAnnouncementDisplay | null>(null);
const remoteItems = ref<SiteFeatureAnnouncement[]>([]);
const remoteLoaded = ref(false);

export function useFeatureAnnouncements() {
  const { $firestore } = useNuxtApp();
  const { tx } = useAppLocale();
  const _store = store();

  async function loadRemote() {
    if (!$firestore) {
      remoteItems.value = [];
      remoteLoaded.value = true;
      return;
    }
    try {
      const snap = await getDoc(
        doc($firestore, SITE_SETTINGS_COLLECTION, FEATURE_ANNOUNCE_DOC)
      );
      remoteItems.value = snap.exists()
        ? parseSiteFeatureAnnouncements(
            snap.data() as Record<string, unknown>
          )
        : [];
    } catch {
      remoteItems.value = [];
    } finally {
      remoteLoaded.value = true;
    }
  }

  function builtInDisplay(): FeatureAnnouncementDisplay[] {
    const user = (_store.user || null) as Record<string, unknown> | null;
    return FEATURE_ANNOUNCEMENTS.filter((a) => !a.hideIf?.(user)).map(
      (a) => ({
        id: a.id,
        icon: a.icon,
        accent: a.accent,
        title: tx(a.titleKey),
        body: tx(a.bodyKey),
        ctaLabel: tx(a.ctaLabelKey),
        ctaTo: a.ctaTo,
        secondaryLabel: a.secondaryLabelKey
          ? tx(a.secondaryLabelKey)
          : undefined,
        secondaryTo: a.secondaryTo,
      })
    );
  }

  function remoteDisplay(): FeatureAnnouncementDisplay[] {
    const user = (_store.user || null) as Record<string, unknown> | null;
    return remoteItems.value
      .filter((a) => a.active)
      .filter((a) => {
        if (!a.hideIfField) return true;
        return !String(user?.[a.hideIfField] ?? "").trim();
      })
      .map((a) => ({
        id: a.id,
        icon: a.icon,
        accent: a.accent,
        title: a.title,
        body: a.body,
        ctaLabel: a.ctaLabel,
        ctaTo: a.ctaTo,
        secondaryLabel: a.secondaryLabel || undefined,
        secondaryTo: a.secondaryTo || undefined,
      }));
  }

  function resolveNext(): FeatureAnnouncementDisplay | null {
    const uid = String(_store.user?.uid || "").trim();
    if (!uid) return null;
    const seen = new Set(readSeenFeatureIds(uid));
    // Remote (yeni → eski) önce, sonra built-in
    const queue = [...remoteDisplay(), ...builtInDisplay()];
    return queue.find((a) => !seen.has(a.id)) || null;
  }

  function dismiss() {
    const uid = String(_store.user?.uid || "").trim();
    const id = current.value?.id;
    if (uid && id) markFeatureSeen(uid, id);
    open.value = false;
    current.value = null;
  }

  async function maybeShow() {
    if (!import.meta.client) return;
    if (!remoteLoaded.value) await loadRemote();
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
    remoteItems,
    dismiss,
    maybeShow,
    loadRemote,
  };
}
