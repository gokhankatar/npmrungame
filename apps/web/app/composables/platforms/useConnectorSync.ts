import { sharedFetch } from "~/utils/common/sharedFetch";

export type ConnectorSyncPlatform = "epic" | "nintendo" | "ubisoft";

export type ConnectorSyncLogEntry = {
  atMs: number;
  status: "uploaded" | "unchanged" | "error";
  count: number | null;
  message: string | null;
  trigger: "manual" | "auto" | null;
  deviceName: string | null;
};

export type ConnectorSyncInfo =
  | { platform: ConnectorSyncPlatform; linked: false }
  | {
      platform: ConnectorSyncPlatform;
      linked: true;
      lastUploadAtMs: number | null;
      lastCheckAtMs: number | null;
      lastStatus: ConnectorSyncLogEntry["status"] | null;
      lastError: string | null;
      gameCount: number;
      devices: Array<{ name: string; lastSeenAtMs: number | null }>;
      entries: ConnectorSyncLogEntry[];
    };

/** Connector'ın otomatik senkron aralığı (connector/src/main.js SYNC_EVERY_MS ile aynı) */
export const CONNECTOR_SYNC_EVERY_MS: Record<ConnectorSyncPlatform, number> = {
  epic: 20 * 60 * 1000,
  nintendo: 60 * 60 * 1000,
  ubisoft: 60 * 60 * 1000,
};

/**
 * Epic / Nintendo / Ubisoft connector senkron durumu + günlüğü.
 * Menü (yalnız bağlı kullanıcıya göster) ve Senkronizasyonlar sayfası paylaşır.
 */
export function useConnectorSync() {
  const { $auth } = useNuxtApp() as any;
  const platforms = useState<ConnectorSyncInfo[]>("connector-sync", () => []);
  const loaded = useState<boolean>("connector-sync-loaded", () => false);
  const loading = useState<boolean>("connector-sync-loading", () => false);
  const error = useState<string>("connector-sync-error", () => "");

  const linked = computed(() =>
    platforms.value.filter(
      (p): p is Extract<ConnectorSyncInfo, { linked: true }> => p.linked
    )
  );
  const hasLinked = computed(() => linked.value.length > 0);

  async function load(force = false) {
    if (!import.meta.client) return;
    // Sayfa ilk açılışta oturum henüz yüklenmemiş olabilir
    await $auth?.authStateReady?.().catch(() => {});
    const token = await $auth?.currentUser?.getIdToken?.().catch(() => null);
    if (!token) return;
    loading.value = true;
    error.value = "";
    try {
      const res = await sharedFetch<{
        enabled: boolean;
        platforms: ConnectorSyncInfo[];
      }>(
        "/api/companion/sync-log",
        { headers: { Authorization: `Bearer ${token}` } },
        // Menü her sayfada sorar: 5 dk paylaş; sayfa "Yenile" ile zorlar
        { ttlMs: 5 * 60 * 1000, force }
      );
      platforms.value = res?.enabled ? res.platforms || [] : [];
      loaded.value = true;
    } catch (e: any) {
      error.value = e?.data?.statusMessage || e?.message || "load_failed";
    } finally {
      loading.value = false;
    }
  }

  return { platforms, linked, hasLinked, loaded, loading, error, load };
}
