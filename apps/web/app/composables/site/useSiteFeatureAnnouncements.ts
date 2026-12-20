import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { SITE_SETTINGS_COLLECTION } from "~/utils/admin/managerOps";
import {
  FEATURE_ANNOUNCE_DOC,
  newFeatureAnnounceId,
  parseSiteFeatureAnnouncements,
  sanitizeSiteFeatureAnnouncement,
  type SiteFeatureAnnouncement,
} from "~/utils/site/featureAnnouncements";
import store from "~/store/store";

export function useSiteFeatureAnnouncements() {
  const { $firestore } = useNuxtApp();
  const _store = store();

  const loading = ref(true);
  const saving = ref(false);
  const errorMsg = ref("");
  const items = ref<SiteFeatureAnnouncement[]>([]);

  const isOwner = computed(() => isChannelOwner(_store.user?.uid));

  async function load() {
    if (!$firestore) {
      errorMsg.value = "Firestore hazır değil";
      loading.value = false;
      return;
    }
    loading.value = true;
    errorMsg.value = "";
    try {
      const snap = await getDoc(
        doc($firestore, SITE_SETTINGS_COLLECTION, FEATURE_ANNOUNCE_DOC)
      );
      items.value = snap.exists()
        ? parseSiteFeatureAnnouncements(
            snap.data() as Record<string, unknown>
          )
        : [];
    } catch (e: any) {
      errorMsg.value = e?.message || "Duyurular yüklenemedi";
      items.value = [];
    } finally {
      loading.value = false;
    }
  }

  async function persist(next: SiteFeatureAnnouncement[]) {
    if (!$firestore || !isOwner.value) {
      throw new Error("Yalnız owner yayınlayabilir");
    }
    saving.value = true;
    errorMsg.value = "";
    try {
      await setDoc(
        doc($firestore, SITE_SETTINGS_COLLECTION, FEATURE_ANNOUNCE_DOC),
        {
          items: next,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      items.value = [...next].sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (e: any) {
      errorMsg.value = e?.message || "Kaydedilemedi";
      throw e;
    } finally {
      saving.value = false;
    }
  }

  async function upsert(
    input: Partial<SiteFeatureAnnouncement> & {
      title: string;
      body: string;
    }
  ) {
    const id = String(input.id || "").trim() || newFeatureAnnounceId();
    const existing = items.value.find((x) => x.id === id);
    const row = sanitizeSiteFeatureAnnouncement({
      id,
      active: input.active ?? existing?.active ?? true,
      icon: input.icon || existing?.icon || "mdi-rocket-launch",
      accent: input.accent || existing?.accent || "#34d399",
      title: input.title,
      body: input.body,
      ctaLabel: input.ctaLabel || existing?.ctaLabel || "İncele",
      ctaTo: input.ctaTo || existing?.ctaTo || "/dashboard",
      secondaryLabel: input.secondaryLabel ?? existing?.secondaryLabel ?? "",
      secondaryTo: input.secondaryTo ?? existing?.secondaryTo ?? "",
      createdAtMs: existing?.createdAtMs || Date.now(),
      hideIfField: input.hideIfField ?? existing?.hideIfField ?? "",
    });
    if (!row) throw new Error("Geçersiz duyuru");
    const without = items.value.filter((x) => x.id !== id);
    await persist([row, ...without]);
  }

  async function setActive(id: string, active: boolean) {
    const next = items.value.map((x) =>
      x.id === id ? { ...x, active } : x
    );
    await persist(next);
  }

  async function remove(id: string) {
    await persist(items.value.filter((x) => x.id !== id));
  }

  return {
    loading,
    saving,
    errorMsg,
    items,
    isOwner,
    load,
    upsert,
    setActive,
    remove,
  };
}
