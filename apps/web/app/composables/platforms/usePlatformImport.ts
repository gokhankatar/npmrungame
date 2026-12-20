import { sharedFetch } from "~/utils/common/sharedFetch";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import store from "~/store/store";
import {
  importDocId,
  type ImportPlatform,
  type ImportRow,
} from "~/utils/platforms/platformImport";
import { isNintendoDemoTitle } from "~/utils/platforms/isNintendoDemoTitle";

/** Firestore: user_platform_games/{uid}/{platform}/{docId} */
export const PLATFORM_GAMES_ROOT = "user_platform_games";

export type PlatformSource = "manual_import" | "companion_sync";

export type StoredPlatformGame = {
  id: string;
  externalGameId: string;
  title: string;
  system: string;
  playtimeSeconds: number | null;
  lastPlayedDate: string | null;
  batchId: string;
  syncId: string;
  importedAtMs: number;
  source: PlatformSource;
  /** "playnite_local": süre Epic'in değil Playnite'ın yerel sayacı */
  playtimeSource: string | null;
  imageUrl: string | null;
  achievements: {
    state: string;
    total: number | null;
    unlocked: number | null;
    items: Array<{
      id: string;
      name: string | null;
      description: string | null;
      hidden: boolean;
      xp: number | null;
      tier: string | null;
      rarityPercent: number | null;
      iconUrl?: string | null;
      unlocked: boolean | null;
      unlockedAt: string | null;
    }>;
  } | null;
};

export type ImportBatch = {
  batchId: string;
  count: number;
  importedAtMs: number;
};

export type PlatformConnection = {
  state: string;
  source: string;
  publishedSyncId: string;
  lastSyncAtMs: number;
  count: number;
  deviceName?: string;
  capabilities?: Record<string, string>;
  warnings?: string[];
};

export type PlatformStatus = {
  platform: ImportPlatform;
  direct: { state: string; reason: string };
  companion: { enabled: boolean };
  connection: PlatformConnection | null;
  devices: Array<{ id: string; name: string; createdAtMs: number; lastSeenAtMs: number; lastSyncAtMs: number }>;
};

const CHUNK = 400;

function newBatchId() {
  return `imp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function usePlatformImport(platform: ImportPlatform) {
  const { $firestore, $auth } = useNuxtApp() as any;
  const _store = store();

  const allDocs = ref<StoredPlatformGame[]>([]);
  const connection = ref<PlatformConnection | null>(null);
  const status = ref<PlatformStatus | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref("");

  const uid = computed(() => _store.user?.uid || "");

  function colRef(fs: Firestore, id: string) {
    return collection(fs, PLATFORM_GAMES_ROOT, id, platform);
  }

  /**
   * Görünür liste:
   *  - companion kayıtları yalnızca YAYIMLANMIŞ syncId'ye aitse (yarım/eski senkron görünmez)
   *  - aynı oyun+sistem hem companion hem manuelde varsa companion kazanır
   */
  const games = computed<StoredPlatformGame[]>(() => {
    const published = connection.value?.publishedSyncId || "";
    const comp = allDocs.value.filter(
      (g) => g.source === "companion_sync" && !!published && g.syncId === published
    );
    const keyOf = (g: StoredPlatformGame) => `${g.externalGameId}__${g.system}`;
    const taken = new Set(comp.map(keyOf));
    const manual = allDocs.value.filter(
      (g) => g.source !== "companion_sync" && !taken.has(keyOf(g))
    );
    const merged = [...comp, ...manual];
    // Nintendo demoları (Kirby Demo, Bananza Demo…) listede görünmesin
    if (platform === "nintendo") {
      return merged.filter((g) => !isNintendoDemoTitle(g.title));
    }
    return merged;
  });

  async function load() {
    const fs = $firestore as Firestore | undefined;
    if (!fs || !uid.value) return;
    loading.value = true;
    error.value = "";
    try {
      const snap = await getDocs(query(colRef(fs, uid.value), limit(5000)));
      allDocs.value = snap.docs.map((d) => {
        const x = d.data() as Record<string, any>;
        return {
          id: d.id,
          externalGameId: String(x.externalGameId || ""),
          title: String(x.title || ""),
          system: String(x.system || ""),
          playtimeSeconds:
            typeof x.playtimeSeconds === "number" ? x.playtimeSeconds : null,
          lastPlayedDate: x.lastPlayedDate ? String(x.lastPlayedDate) : null,
          batchId: String(x.batchId || ""),
          syncId: String(x.syncId || ""),
          importedAtMs: Number(x.importedAtMs || 0),
          source: x.source === "companion_sync" ? "companion_sync" : "manual_import",
          playtimeSource: x.playtimeSource ? String(x.playtimeSource) : null,
          imageUrl: typeof x.imageUrl === "string" && x.imageUrl.startsWith("https://") ? x.imageUrl : null,
          achievements:
            x.achievements && typeof x.achievements === "object"
              ? {
                  state: String(x.achievements.state || "unknown"),
                  total: typeof x.achievements.total === "number" ? x.achievements.total : null,
                  unlocked: typeof x.achievements.unlocked === "number" ? x.achievements.unlocked : null,
                  items: Array.isArray(x.achievements.items) ? x.achievements.items : [],
                }
              : null,
        };
      });
      const c = await getDoc(doc(fs, "platform_connections", `${uid.value}_${platform}`));
      connection.value = c.exists() ? ({ ...(c.data() as any) } as PlatformConnection) : null;
    } catch (e: any) {
      error.value = e?.code || e?.message || "load_failed";
    } finally {
      loading.value = false;
    }
  }

  // --------------------------------------------------------------- sunucu API
  async function authHeaders() {
    const token = await $auth?.currentUser?.getIdToken?.();
    return token ? { Authorization: `Bearer ${token}` } : undefined;
  }

  /**
   * shared: panel özetleri gibi salt-okur yerler aynı anda çağırınca tek istek.
   * Eşleştirme / bağla-kes akışları varsayılan (taze) çağrıyı kullanır.
   */
  async function loadStatus(opts?: { shared?: boolean }) {
    const headers = await authHeaders();
    if (!headers) return;
    const url = `/api/platforms/${platform}/status`;
    try {
      status.value = await sharedFetch<PlatformStatus>(
        url,
        { headers },
        { force: !opts?.shared }
      );
    } catch {
      status.value = null;
    }
  }

  async function createPairCode(): Promise<{ code: string; expiresAtMs: number } | null> {
    const headers = await authHeaders();
    if (!headers) return null;
    try {
      return await $fetch(`/api/companion/pair`, { method: "POST", headers, body: { platform } });
    } catch (e: any) {
      error.value = e?.statusMessage || e?.statusCode || "pair_failed";
      return null;
    }
  }

  async function revokeDevice(id: string) {
    const headers = await authHeaders();
    if (!headers) return;
    try {
      await $fetch(`/api/companion/devices/${encodeURIComponent(id)}`, { method: "DELETE", headers });
      await loadStatus();
    } catch (e: any) {
      error.value = e?.statusMessage || "revoke_failed";
    }
  }

  async function disconnect() {
    const headers = await authHeaders();
    if (!headers) return;
    try {
      await $fetch(`/api/platforms/${platform}/disconnect`, { method: "POST", headers });
      await Promise.all([load(), loadStatus()]);
    } catch (e: any) {
      error.value = e?.statusMessage || "disconnect_failed";
    }
  }

  /** Doğrulanmış satırları kaydeder; aynı oyun+sistem varsa üzerine yazar. */
  async function commit(rows: ImportRow[]): Promise<{ batchId: string; count: number } | null> {
    const fs = $firestore as Firestore | undefined;
    if (!fs || !uid.value || !rows.length) return null;
    saving.value = true;
    error.value = "";
    const batchId = newBatchId();
    const now = Date.now();
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const wb = writeBatch(fs);
        for (const r of rows.slice(i, i + CHUNK)) {
          wb.set(doc(colRef(fs, uid.value), importDocId(r)), {
            platform,
            externalGameId: r.externalGameId,
            title: r.title,
            system: r.system,
            playtimeSeconds: r.playtimeSeconds,
            lastPlayedDate: r.lastPlayedDate,
            precision: r.lastPlayedDate ? "day" : null,
            source: "manual_import",
            batchId,
            importedAtMs: now,
            updatedAt: serverTimestamp(),
          });
        }
        await wb.commit();
      }
      await load();
      return { batchId, count: rows.length };
    } catch (e: any) {
      error.value = e?.code || e?.message || "save_failed";
      return null;
    } finally {
      saving.value = false;
    }
  }

  async function deleteDocs(ids: string[]) {
    const fs = $firestore as Firestore | undefined;
    if (!fs || !uid.value || !ids.length) return;
    saving.value = true;
    error.value = "";
    try {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const wb = writeBatch(fs);
        for (const id of ids.slice(i, i + CHUNK)) {
          wb.delete(doc(colRef(fs, uid.value), id));
        }
        await wb.commit();
      }
      await load();
    } catch (e: any) {
      error.value = e?.code || e?.message || "delete_failed";
    } finally {
      saving.value = false;
    }
  }

  const manualDocs = computed(() => allDocs.value.filter((g) => g.source !== "companion_sync"));

  /** Bir içe aktarma grubunu geri al (yalnızca manuel kayıtlar; companion'a dokunmaz). */
  const undoBatch = (batchId: string) =>
    deleteDocs(manualDocs.value.filter((g) => g.batchId === batchId).map((g) => g.id));

  /** Yalnızca manuel kayıtları siler; companion verisi için "Bağlantıyı kes" kullanılır. */
  const clearAll = () => deleteDocs(manualDocs.value.map((g) => g.id));

  async function removeOne(id: string) {
    const fs = $firestore as Firestore | undefined;
    if (!fs || !uid.value) return;
    try {
      await deleteDoc(doc(colRef(fs, uid.value), id));
      allDocs.value = allDocs.value.filter((g) => g.id !== id);
    } catch (e: any) {
      error.value = e?.code || e?.message || "delete_failed";
    }
  }

  const batches = computed<ImportBatch[]>(() => {
    const m = new Map<string, ImportBatch>();
    for (const g of manualDocs.value) {
      const b = m.get(g.batchId) || {
        batchId: g.batchId,
        count: 0,
        importedAtMs: g.importedAtMs,
      };
      b.count++;
      b.importedAtMs = Math.max(b.importedAtMs, g.importedAtMs);
      m.set(g.batchId, b);
    }
    return [...m.values()].sort((a, b) => b.importedAtMs - a.importedAtMs);
  });

  const stats = computed(() => {
    let totalSeconds = 0;
    let known = 0;
    const bySystem: Record<string, number> = {};
    const titles = new Set<string>();
    let lastPlayed: string | null = null;
    for (const g of games.value) {
      titles.add(g.externalGameId || g.title);
      if (g.playtimeSeconds != null) {
        totalSeconds += g.playtimeSeconds;
        known++;
        const k = g.system || "all";
        bySystem[k] = (bySystem[k] || 0) + g.playtimeSeconds;
      }
      if (g.lastPlayedDate && (!lastPlayed || g.lastPlayedDate > lastPlayed)) {
        lastPlayed = g.lastPlayedDate;
      }
    }
    return {
      entries: games.value.length,
      uniqueTitles: titles.size,
      knownPlaytimeEntries: known,
      unknownPlaytimeEntries: games.value.length - known,
      totalSeconds,
      bySystem,
      lastPlayed,
    };
  });

  return {
    uid,
    games,
    connection,
    status,
    loading,
    saving,
    error,
    batches,
    stats,
    load,
    loadStatus,
    createPairCode,
    revokeDevice,
    disconnect,
    commit,
    undoBatch,
    clearAll,
    removeOne,
  };
}
