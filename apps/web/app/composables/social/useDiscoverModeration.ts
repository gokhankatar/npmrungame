import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";
import {
  DISCOVER_SETTINGS_DOC,
  emptyDiscoverModSettings,
  parseDiscoverModSettings,
  SITE_SETTINGS_COLLECTION,
  type DiscoverModSettings,
  type DiscoverReport,
} from "~/utils/admin/managerOps";

function settingsRef(firestore: Firestore) {
  return doc(firestore, SITE_SETTINGS_COLLECTION, DISCOVER_SETTINGS_DOC);
}

export async function fetchDiscoverModSettings(
  firestore: Firestore
): Promise<DiscoverModSettings> {
  try {
    const snap = await getDoc(settingsRef(firestore));
    if (!snap.exists()) return emptyDiscoverModSettings();
    return parseDiscoverModSettings(snap.data() as Record<string, unknown>);
  } catch {
    return emptyDiscoverModSettings();
  }
}

async function writeDiscoverModSettings(
  firestore: Firestore,
  next: DiscoverModSettings
) {
  await setDoc(
    settingsRef(firestore),
    {
      hiddenUids: next.hiddenUids,
      reports: next.reports,
      featuredUid: next.featuredUid,
      weekScoreUid: next.weekScoreUid,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function useDiscoverModeration() {
  const { $firestore } = useNuxtApp();
  const mod = ref<DiscoverModSettings>(emptyDiscoverModSettings());
  const busy = ref(false);

  async function reload() {
    if (!$firestore) return;
    mod.value = await fetchDiscoverModSettings($firestore as Firestore);
  }

  async function withFresh(
    mutator: (cur: DiscoverModSettings) => DiscoverModSettings
  ) {
    if (!$firestore || busy.value) return;
    busy.value = true;
    try {
      const cur = await fetchDiscoverModSettings($firestore as Firestore);
      const next = mutator(cur);
      await writeDiscoverModSettings($firestore as Firestore, next);
      mod.value = next;
    } finally {
      busy.value = false;
    }
  }

  async function hidePlayer(uid: string) {
    if (!uid) return;
    await withFresh((cur) => ({
      ...cur,
      hiddenUids: [...new Set([...cur.hiddenUids, uid])],
    }));
  }

  async function unhidePlayer(uid: string) {
    if (!uid) return;
    await withFresh((cur) => ({
      ...cur,
      hiddenUids: cur.hiddenUids.filter((u) => u !== uid),
    }));
  }

  async function reportPlayer(
    uid: string,
    byUid: string,
    byName: string,
    note = ""
  ) {
    if (!uid || !byUid) return;
    await withFresh((cur) => {
      const filtered = cur.reports.filter(
        (r) => !(r.uid === uid && r.byUid === byUid)
      );
      const row: DiscoverReport = {
        uid,
        byUid,
        byName: byName || tt("Yönetici"),
        note: note.trim().slice(0, 500),
        atMs: Date.now(),
      };
      return {
        ...cur,
        reports: [row, ...filtered].slice(0, 200),
      };
    });
  }

  async function clearReportsFor(uid: string) {
    if (!uid) return;
    await withFresh((cur) => ({
      ...cur,
      reports: cur.reports.filter((r) => r.uid !== uid),
    }));
  }

  async function setFeatured(uid: string | null) {
    await withFresh((cur) => ({
      ...cur,
      featuredUid: uid || null,
    }));
  }

  async function setWeekScore(uid: string | null) {
    await withFresh((cur) => ({
      ...cur,
      weekScoreUid: uid || null,
    }));
  }

  function isHidden(uid: string) {
    return mod.value.hiddenUids.includes(uid);
  }

  function isReported(uid: string) {
    return mod.value.reports.some((r) => r.uid === uid);
  }

  return {
    mod,
    busy,
    reload,
    hidePlayer,
    unhidePlayer,
    reportPlayer,
    clearReportsFor,
    setFeatured,
    setWeekScore,
    isHidden,
    isReported,
  };
}
