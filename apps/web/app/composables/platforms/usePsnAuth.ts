import store from "~/store/store";
import { savePrivateProfile } from "~/utils/auth/privateProfile";
import type { PrivateProfilePatch } from "~~/shared/privateUserFields";
import { useAppLocale } from "~/composables/ui/useAppLocale";

export type PsnRefreshedToken = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  refreshTokenExpiresAt?: number;
};

/**
 * PSN token’larını client store + gizli üye kaydında (sunucu) tut (YouTube ile aynı model).
 * NPSSO asla saklanmaz.
 */
export function usePsnAuth() {
  const { $auth } = useNuxtApp();
  const _store = store();
  const { locale } = useAppLocale();

  const user = computed(() => _store.user);
  const linked = computed(() =>
    Boolean(String(user.value?.psnOnlineId || "").trim())
  );
  const accessToken = computed(() =>
    String(user.value?.psnAccessToken || "").trim()
  );
  const refreshToken = computed(() =>
    String(user.value?.psnRefreshToken || "").trim() || null
  );
  const expiresAt = computed(() =>
    user.value?.psnTokenExpiresAt != null
      ? Number(user.value.psnTokenExpiresAt)
      : null
  );

  function authBody() {
    return {
      accessToken: accessToken.value,
      refreshToken: refreshToken.value,
      expiresAt: expiresAt.value,
      /** Cache key / presence için (token cache’e yazılmaz) */
      onlineId: String(user.value?.psnOnlineId || "").trim() || null,
      accountId: String(user.value?.psnAccountId || "").trim() || null,
      /** PSN Accept-Language — panel dili (tr → tr-TR, en → en-US) */
      lang: locale.value === "en" ? "en" : "tr",
    };
  }

  async function persistRefreshed(refreshed: PsnRefreshedToken | null | undefined) {
    if (!refreshed?.accessToken || !_store.user?.uid) return;
    const patch: PrivateProfilePatch = {
      psnAccessToken: refreshed.accessToken,
      psnTokenExpiresAt: refreshed.expiresAt,
    };
    if (refreshed.refreshToken) {
      patch.psnRefreshToken = refreshed.refreshToken;
    }
    if (refreshed.refreshTokenExpiresAt) {
      patch.psnRefreshTokenExpiresAt = refreshed.refreshTokenExpiresAt;
    }
    await savePrivateProfile($auth?.currentUser, patch);
    _store.setUser({
      ..._store.user,
      psnAccessToken: refreshed.accessToken,
      psnRefreshToken: refreshed.refreshToken || _store.user.psnRefreshToken,
      psnTokenExpiresAt: refreshed.expiresAt,
      psnRefreshTokenExpiresAt:
        refreshed.refreshTokenExpiresAt ||
        _store.user.psnRefreshTokenExpiresAt,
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
