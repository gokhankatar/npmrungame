import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import {
  PRODUCT_ROADMAP,
  ROADMAP_ICONS,
  type ProductRoadmapCustomItem,
  type RoadmapStatus,
  type RoadmapViewItem,
} from "~/utils/site/productRoadmap";
import { SITE_SETTINGS_COLLECTION } from "~/utils/admin/managerOps";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import store from "~/store/store";

const DOC_ID = "product_roadmap";

function newCustomId() {
  return `custom_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function sanitizeCustom(raw: unknown): ProductRoadmapCustomItem | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = String(row.id || "").trim();
  const title = String(row.title || "").trim().slice(0, 120);
  if (!id || !title) return null;
  const status = String(row.status || "planned") as RoadmapStatus;
  const okStatus = ["planned", "research", "in_progress", "done"].includes(
    status
  );
  const iconRaw = String(row.icon || "mdi-map-marker-path").trim();
  const icon = ROADMAP_ICONS.includes(iconRaw as (typeof ROADMAP_ICONS)[number])
    ? iconRaw
    : "mdi-map-marker-path";
  return {
    id,
    title,
    blurb: String(row.blurb || "").trim().slice(0, 500),
    status: okStatus ? status : "planned",
    icon,
    createdAtMs: Number(row.createdAtMs) || Date.now(),
  };
}

export function useProductRoadmap() {
  const { $firestore } = useNuxtApp();
  const { tx } = useAppLocale();
  const _store = store();

  const loading = ref(true);
  const saving = ref(false);
  const errorMsg = ref("");
  const customItems = ref<ProductRoadmapCustomItem[]>([]);
  const statusOverrides = ref<Record<string, RoadmapStatus>>({});

  const isOwner = computed(() => isChannelOwner(_store.user?.uid));

  const items = computed<RoadmapViewItem[]>(() => {
    const builtIn: RoadmapViewItem[] = PRODUCT_ROADMAP.map((item) => ({
      id: item.id,
      title: tx(item.titleKey),
      blurb: tx(item.blurbKey),
      status: statusOverrides.value[item.id] || item.status,
      icon: item.icon,
      source: "builtin",
    }));
    const custom: RoadmapViewItem[] = customItems.value.map((item) => ({
      id: item.id,
      title: item.title,
      blurb: item.blurb,
      status: item.status,
      icon: item.icon,
      source: "custom",
    }));
    return [...builtIn, ...custom];
  });

  /** Aktif yol haritası — tamamlananlar changelog’da */
  const activeItems = computed(() =>
    items.value.filter((i) => i.status !== "done")
  );
  const doneItems = computed(() =>
    items.value.filter((i) => i.status === "done")
  );

  async function persist(nextCustom: ProductRoadmapCustomItem[], nextOverrides: Record<string, RoadmapStatus>) {
    if (!$firestore || !isOwner.value) {
      throw new Error("Yalnız owner düzenleyebilir");
    }
    saving.value = true;
    errorMsg.value = "";
    try {
      await setDoc(
        doc($firestore, SITE_SETTINGS_COLLECTION, DOC_ID),
        {
          items: nextCustom,
          statusOverrides: nextOverrides,
          updatedAt: serverTimestamp(),
          updatedBy: _store.user?.uid || null,
        },
        { merge: true }
      );
      customItems.value = nextCustom;
      statusOverrides.value = nextOverrides;
    } catch (e: any) {
      errorMsg.value = e?.message || "Kaydedilemedi";
      throw e;
    } finally {
      saving.value = false;
    }
  }

  async function load() {
    loading.value = true;
    errorMsg.value = "";
    try {
      if (!$firestore) return;
      const snap = await getDoc(
        doc($firestore, SITE_SETTINGS_COLLECTION, DOC_ID)
      );
      if (!snap.exists()) {
        customItems.value = [];
        statusOverrides.value = {};
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const list = Array.isArray(data.items) ? data.items : [];
      customItems.value = list
        .map(sanitizeCustom)
        .filter(Boolean) as ProductRoadmapCustomItem[];

      const overrides: Record<string, RoadmapStatus> = {};
      const raw = data.statusOverrides;
      if (raw && typeof raw === "object") {
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
          const st = String(v) as RoadmapStatus;
          if (["planned", "research", "in_progress", "done"].includes(st)) {
            overrides[k] = st;
          }
        }
      }
      statusOverrides.value = overrides;
    } catch (e: any) {
      errorMsg.value = e?.message || "Yol haritası yüklenemedi";
    } finally {
      loading.value = false;
    }
  }

  async function addCustomItem(input: {
    title: string;
    blurb: string;
    status: RoadmapStatus;
    icon: string;
  }) {
    const title = String(input.title || "").trim().slice(0, 120);
    if (title.length < 2) throw new Error("Başlık gerekli");
    const item: ProductRoadmapCustomItem = {
      id: newCustomId(),
      title,
      blurb: String(input.blurb || "").trim().slice(0, 500),
      status: input.status,
      icon: ROADMAP_ICONS.includes(input.icon as (typeof ROADMAP_ICONS)[number])
        ? input.icon
        : "mdi-map-marker-path",
      createdAtMs: Date.now(),
    };
    await persist([...customItems.value, item], { ...statusOverrides.value });
  }

  async function setItemStatus(id: string, status: RoadmapStatus) {
    const customIdx = customItems.value.findIndex((c) => c.id === id);
    if (customIdx >= 0) {
      const next = customItems.value.map((c) =>
        c.id === id ? { ...c, status } : c
      );
      await persist(next, { ...statusOverrides.value });
      return;
    }
    if (PRODUCT_ROADMAP.some((b) => b.id === id)) {
      await persist([...customItems.value], {
        ...statusOverrides.value,
        [id]: status,
      });
    }
  }

  async function removeCustomItem(id: string) {
    if (!id.startsWith("custom_")) return;
    await persist(
      customItems.value.filter((c) => c.id !== id),
      { ...statusOverrides.value }
    );
  }

  return {
    loading,
    saving,
    errorMsg,
    isOwner,
    items,
    activeItems,
    doneItems,
    load,
    addCustomItem,
    setItemStatus,
    removeCustomItem,
  };
}
