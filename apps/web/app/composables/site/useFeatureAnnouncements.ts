import { arrayUnion, doc, getDoc, updateDoc } from "firebase/firestore";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { SITE_SETTINGS_COLLECTION } from "~/utils/admin/managerOps";
import {
  FEATURE_ANNOUNCE_DOC,
  FEATURE_ANNOUNCEMENTS,
  markFeatureSeen,
  parseSiteFeatureAnnouncements,
  readSeenFeatureIds,
  clearSeenFeatureIds,
  writeSeenFeatureIds,
  type FeatureAnnouncementDisplay,
  type SiteFeatureAnnouncement,
} from "~/utils/site/featureAnnouncements";
import { RELEASE_NOTES, releaseNoteBody } from "~/utils/site/releaseNotes";

/** Shared state — panel layout tek popup, zil menüsü aynı kuyruğu okur */
const open = ref(false);
const current = ref<FeatureAnnouncementDisplay | null>(null);
const remoteItems = ref<SiteFeatureAnnouncement[]>([]);
const remoteLoaded = ref(false);
/** localStorage reaktif değil: görüldü bilgisi değişince listeyi yenilemek için */
const seenVersion = ref(0);
/** Önizleme açıkken "görüldü" işaretlenmez */
const previewing = ref(false);
/** Yalnızca bu oturumda, kaydedilmeyen demo duyurular (owner testi için) */
const localDemos = ref<FeatureAnnouncementDisplay[]>([]);
let seenSyncedFor: string | null = null;
/** Pop-up bu kadar ekranda kaldıysa okunmuş sayılır: kapatmadan sayfayı yenileyen aynı duyuruyu tekrar görmez */
const READ_AFTER_MS = 4_000;
let readTimer: ReturnType<typeof setTimeout> | undefined;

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

  /** Başka cihazda okunmuş duyurular burada da okunmuş sayılsın */
  async function syncSeen(): Promise<boolean> {
    const uid = String(_store.user?.uid || "").trim();
    if (!uid || !$firestore) return false;
    if (seenSyncedFor === uid) return true;
    try {
      const snap = await getDoc(doc($firestore, "registered_users", uid));
      const remote = (snap.data() as any)?.featureSeen;
      const remoteIds: string[] = Array.isArray(remote)
        ? remote.map(String).filter(Boolean)
        : [];
      const local = readSeenFeatureIds(uid);
      const merged = [...new Set([...remoteIds, ...local])];
      if (merged.length !== local.length) writeSeenFeatureIds(uid, merged);
      const missing = local.filter((id) => !remoteIds.includes(id));
      if (missing.length) {
        void updateDoc(doc($firestore, "registered_users", uid), {
          featureSeen: arrayUnion(...missing),
        }).catch(() => {});
      }
      seenSyncedFor = uid;
      seenVersion.value++;
      return true;
    } catch {
      return false; // bir sonraki açılışta yeniden denenir
    }
  }

  async function ensureLoaded() {
    if (!remoteLoaded.value) await loadRemote();
    return syncSeen();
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
        autoCloseMs: a.autoCloseMs,
        art: a.art,
        steps: a.steps?.map((st) => ({ icon: st.icon, text: tx(st.key) })),
      })
    );
  }

  /** Öncelikli kod içi duyurular (kuyruğun en önünde) */
  function priorityIds() {
    return new Set(FEATURE_ANNOUNCEMENTS.filter((a) => a.priority).map((a) => a.id));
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

  /** Kodla yayınlanan sürüm notu: yalnızca en yenisi popup olur */
  function releaseDisplay(): FeatureAnnouncementDisplay[] {
    const latest = RELEASE_NOTES[0];
    if (!latest) return [];
    return [
      {
        id: latest.id,
        icon: latest.icon,
        accent: latest.accent,
        title: latest.title,
        body: releaseNoteBody(latest),
        ctaLabel: latest.ctaLabel,
        ctaTo: latest.ctaTo,
        secondaryLabel: latest.secondaryLabel,
        secondaryTo: latest.secondaryTo,
      },
    ];
  }

  /** Tüm kuyruk: demo → remote (yeni→eski) → sürüm notu → built-in */
  function fullQueue(): FeatureAnnouncementDisplay[] {
    const prio = priorityIds();
    const builtIn = builtInDisplay();
    return [
      ...localDemos.value,
      ...builtIn.filter((a) => prio.has(a.id)),
      ...remoteDisplay(),
      ...releaseDisplay(),
      ...builtIn.filter((a) => !prio.has(a.id)),
    ];
  }

  /** Owner testi: bir kod içi duyuruyu önizle (okundu işaretlenmez) */
  function previewBuiltIn(id: string) {
    const item = builtInDisplay().find((a) => a.id === id);
    if (item) showPreview(item);
  }

  /** Henüz okunmamış duyurular (zil menüsü + popup bunu kullanır) */
  const pending = computed<FeatureAnnouncementDisplay[]>(() => {
    // bağımlılıklar
    void seenVersion.value;
    void remoteItems.value;
    void localDemos.value;
    const uid = String(_store.user?.uid || "").trim();
    if (!uid) return [];
    const seen = new Set(readSeenFeatureIds(uid));
    return fullQueue().filter((a) => !seen.has(a.id));
  });

  function resolveNext(): FeatureAnnouncementDisplay | null {
    return pending.value[0] || null;
  }

  function markSeen(id: string) {
    const uid = String(_store.user?.uid || "").trim();
    if (!uid || !id) return;
    markFeatureSeen(uid, id);
    seenVersion.value++;
    if ($firestore && !id.startsWith("demo-")) {
      void updateDoc(doc($firestore, "registered_users", uid), {
        featureSeen: arrayUnion(id),
      }).catch(() => {});
    }
  }

  function dismiss() {
    clearTimeout(readTimer);
    const id = current.value?.id;
    if (id && !previewing.value) markSeen(id);
    previewing.value = false;
    open.value = false;
    current.value = null;
  }

  async function maybeShow() {
    if (!import.meta.client) return;
    // Başka cihazda okunanlar bilinmiyorsa pop-up açma: okunmuş duyuru tekrar çıkabilir (zilde yine durur)
    if (!(await ensureLoaded()) || open.value) return;
    seenVersion.value++; // başka sekmede okunmuş olabilir
    const next = resolveNext();
    if (!next) {
      open.value = false;
      current.value = null;
      return;
    }
    previewing.value = false;
    current.value = next;
    open.value = true;
    clearTimeout(readTimer);
    readTimer = setTimeout(() => {
      if (open.value && !previewing.value && current.value?.id === next.id) markSeen(next.id);
    }, READ_AFTER_MS);
  }

  /** Zil menüsünden bir duyuruyu aç (okundu sayılır) */
  function openAnnouncement(id: string) {
    const found = fullQueue().find((a) => a.id === id);
    if (!found) return;
    previewing.value = false;
    current.value = found;
    open.value = true;
  }

  /** Owner testi: kullanıcı nasıl görür — okundu işaretlenmez */
  function showPreview(item: FeatureAnnouncementDisplay) {
    previewing.value = true;
    current.value = item;
    open.value = true;
  }

  /** Owner testi: yalnızca bu oturumda görünen demo duyuru ekle */
  function addLocalDemo() {
    const n = localDemos.value.length + 1;
    const stamp = Date.now();
    localDemos.value = [
      {
        id: `demo-${stamp}`,
        icon: "mdi-party-popper",
        accent: "#a78bfa",
        title: `Demo duyuru #${n}`,
        body: "Bu bir test duyurusu. Kullanıcılar yeni özellikleri böyle görür.\n• Zil ikonunda “yeni” rozeti çıkar\n• Okuyunca bildirimlerden kaybolur",
        ctaLabel: "Anladım",
        ctaTo: "/dashboard/announcements",
      },
      ...localDemos.value,
    ];
  }

  /** Owner testi: kendi "görüldü" kaydını sıfırla (gerçek kullanıcı akışı) */
  function resetSeen() {
    const uid = String(_store.user?.uid || "").trim();
    if (!uid || !import.meta.client) return;
    clearSeenFeatureIds(uid);
    if ($firestore) {
      void updateDoc(doc($firestore, "registered_users", uid), {
        featureSeen: [],
      }).catch(() => {});
    }
    seenVersion.value++;
  }

  return {
    builtInDisplay,
    open,
    current,
    remoteItems,
    pending,
    previewing,
    dismiss,
    maybeShow,
    loadRemote,
    ensureLoaded,
    openAnnouncement,
    markSeen,
    showPreview,
    previewBuiltIn,
    addLocalDemo,
    resetSeen,
    fullQueue,
  };
}
