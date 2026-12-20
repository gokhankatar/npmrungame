import store from "~/store/store";
import { savePrivateProfile } from "~/utils/auth/privateProfile";
import type { PrivateProfilePatch } from "~~/shared/privateUserFields";

export type XboxRefreshedToken = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: number;
};

/**
 * Xbox MSA token’larını client store + gizli üye kaydında (sunucu) tut (YouTube ile aynı model).
 * XSTS her istekte sunucuda üretilir.
 */
export function useXboxAuth() {
  const { $auth } = useNuxtApp();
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
    if (!refreshed?.accessToken || !_store.user?.uid) return;
    const patch: PrivateProfilePatch = {
      xboxAccessToken: refreshed.accessToken,
      xboxTokenExpiresAt: refreshed.expiresAt,
    };
    if (refreshed.refreshToken) {
      patch.xboxRefreshToken = refreshed.refreshToken;
    }
    await savePrivateProfile($auth?.currentUser, patch);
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
