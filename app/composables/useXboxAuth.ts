import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import store from "~/store/store";

export type XboxRefreshedToken = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

/**
 * Xbox MSA token’larını client store + Firestore’da tut (YouTube ile aynı model).
 * XSTS her istekte sunucuda üretilir.
 */
export function useXboxAuth() {
  const { $firestore } = useNuxtApp();
  const _store = store();

  const user = computed(() => _store.user);
  const linked = computed(() =>
    Boolean(String(user.value?.xboxXuid || "").trim())
  );
  const accessToken = computed(() =>
    String(user.value?.xboxAccessToken || "").trim()
  );
  const refreshToken = computed(() =>
    String(user.value?.xboxRefreshToken || "").trim() || null
  );
  const expiresAt = computed(() =>
    user.value?.xboxTokenExpiresAt != null
      ? Number(user.value.xboxTokenExpiresAt)
      : null
  );

  function authBody() {
    return {
      accessToken: accessToken.value,
      refreshToken: refreshToken.value,
      expiresAt: expiresAt.value,
      xuid: String(user.value?.xboxXuid || "").trim() || null,
      gamertag: String(user.value?.xboxGamertag || "").trim() || null,
    };
  }

  async function persistRefreshed(
    refreshed: XboxRefreshedToken | null | undefined
  ) {
    if (!refreshed?.accessToken || !_store.user?.uid || !$firestore) return;
    const uid = _store.user.uid;
    const patch: Record<string, unknown> = {
      xboxAccessToken: refreshed.accessToken,
      xboxTokenExpiresAt: refreshed.expiresAt,
      updatedAt: serverTimestamp(),
    };
    if (refreshed.refreshToken) {
      patch.xboxRefreshToken = refreshed.refreshToken;
    }
    await updateDoc(doc($firestore, "registered_users", uid), patch);
    _store.setUser({
      ..._store.user,
      xboxAccessToken: refreshed.accessToken,
      xboxRefreshToken:
        refreshed.refreshToken || _store.user.xboxRefreshToken,
      xboxTokenExpiresAt: refreshed.expiresAt,
    });
  }

  return {
    user,
    linked,
    accessToken,
    refreshToken,
    expiresAt,
    authBody,
    persistRefreshed,
  };
}
