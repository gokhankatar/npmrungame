import { deleteField, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import store from "~/store/store";
import { savePrivateProfile } from "~/utils/auth/privateProfile";
import {
  clampMonthlyGameGoal,
  resolveMonthlyGameGoal,
} from "~/utils/games/monthlyGoal";
import {
  clampYearlyGameGoal,
  resolveYearlyGameGoal,
} from "~/utils/games/yearlyGoal";
import {
  resolveDiscoverPrivacy,
  type DiscoverPrivacy,
} from "~/utils/social/discoverPrivacy";

export type UserProfilePatch = {
  firstName?: string;
  lastName?: string;
  phone?: string;
  avatarUrl?: string | null;
  username?: string;
  yearlyGameGoal?: number;
  monthlyGameGoal?: number;
  activityPublic?: boolean;
  discoverVisible?: boolean;
  discoverShowLive?: boolean;
  discoverShowLists?: boolean;
  discoverShowPlatforms?: boolean;
  /** Arkadaş canlı oyuna girince bildirim (varsayılan açık) */
  notifyFriendLive?: boolean;
  /** Bitirme durumu: süreye ek olarak bitişi gösteren başarımlar da kullanılsın (varsayılan kapalı = yalnız süre) */
  completionUseAchievements?: boolean;
};

const AVATAR_BUCKET = "npmrungame_avatars";
const MAX_AVATAR_BYTES = 3 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

export function useUserProfile() {
  const { $auth, $firestore, $supabase } = useNuxtApp();
  const _store = store();

  const saving = ref(false);
  const uploading = ref(false);
  const error = ref("");

  const user = computed(() => _store.user);

  const displayName = computed(() => {
    const u = user.value;
    if (!u) return tt("oyuncu");
    const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
    return full || u.username || u.displayName || u.email || tt("oyuncu");
  });

  const avatarSrc = computed(() => {
    const u = user.value;
    return (u?.avatarUrl || u?.photoURL || "") as string;
  });

  const yearlyGameGoal = computed(() =>
    resolveYearlyGameGoal(user.value?.yearlyGameGoal)
  );

  const monthlyGameGoal = computed(() =>
    resolveMonthlyGameGoal(user.value?.monthlyGameGoal)
  );

  const activityPublic = computed(() =>
    Boolean(user.value?.activityPublic)
  );

  const discoverPrivacy = computed((): DiscoverPrivacy =>
    resolveDiscoverPrivacy(user.value as Record<string, any> | null)
  );

  async function patchProfile(patch: UserProfilePatch) {
    const uid = user.value?.uid;
    if (!uid || !$firestore) throw new Error(tt("Oturum bulunamadı"));

    error.value = "";
    saving.value = true;
    try {
      const payload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };

      if (patch.firstName !== undefined) payload.firstName = patch.firstName.trim();
      if (patch.lastName !== undefined) payload.lastName = patch.lastName.trim();
      if (patch.phone !== undefined) {
        await savePrivateProfile($auth?.currentUser, { phone: patch.phone.trim() || null });
      }
      if (patch.username !== undefined) payload.username = patch.username.trim();
      if (patch.yearlyGameGoal !== undefined) {
        payload.yearlyGameGoal = clampYearlyGameGoal(patch.yearlyGameGoal);
      }
      if (patch.monthlyGameGoal !== undefined) {
        payload.monthlyGameGoal = clampMonthlyGameGoal(patch.monthlyGameGoal);
      }
      if (patch.activityPublic !== undefined) {
        payload.activityPublic = Boolean(patch.activityPublic);
      }
      if (patch.discoverVisible !== undefined) {
        payload.discoverVisible = Boolean(patch.discoverVisible);
      }
      if (patch.discoverShowLive !== undefined) {
        payload.discoverShowLive = Boolean(patch.discoverShowLive);
      }
      if (patch.discoverShowLists !== undefined) {
        payload.discoverShowLists = Boolean(patch.discoverShowLists);
      }
      if (patch.discoverShowPlatforms !== undefined) {
        payload.discoverShowPlatforms = Boolean(patch.discoverShowPlatforms);
      }
      if (patch.notifyFriendLive !== undefined) {
        payload.notifyFriendLive = Boolean(patch.notifyFriendLive);
      }
      if (patch.completionUseAchievements !== undefined) {
        payload.completionUseAchievements = Boolean(patch.completionUseAchievements);
      }
      if (patch.avatarUrl === null) payload.avatarUrl = deleteField();
      else if (patch.avatarUrl !== undefined) payload.avatarUrl = patch.avatarUrl;

      await updateDoc(doc($firestore, "registered_users", uid), payload);

      const nextUser = { ...user.value, updatedAt: new Date().toISOString() } as Record<
        string,
        unknown
      >;
      if (patch.firstName !== undefined) nextUser.firstName = payload.firstName;
      if (patch.lastName !== undefined) nextUser.lastName = payload.lastName;
      if (patch.phone !== undefined) nextUser.phone = patch.phone.trim();
      if (patch.username !== undefined) nextUser.username = payload.username;
      if (patch.yearlyGameGoal !== undefined) {
        nextUser.yearlyGameGoal = payload.yearlyGameGoal;
      }
      if (patch.monthlyGameGoal !== undefined) {
        nextUser.monthlyGameGoal = payload.monthlyGameGoal;
      }
      if (patch.activityPublic !== undefined) {
        nextUser.activityPublic = payload.activityPublic;
      }
      if (patch.discoverVisible !== undefined) {
        nextUser.discoverVisible = payload.discoverVisible;
      }
      if (patch.discoverShowLive !== undefined) {
        nextUser.discoverShowLive = payload.discoverShowLive;
      }
      if (patch.discoverShowLists !== undefined) {
        nextUser.discoverShowLists = payload.discoverShowLists;
      }
      if (patch.discoverShowPlatforms !== undefined) {
        nextUser.discoverShowPlatforms = payload.discoverShowPlatforms;
      }
      if (patch.notifyFriendLive !== undefined) {
        nextUser.notifyFriendLive = payload.notifyFriendLive;
      }
      if (patch.completionUseAchievements !== undefined) {
        nextUser.completionUseAchievements = payload.completionUseAchievements;
      }
      if (patch.avatarUrl === null) delete nextUser.avatarUrl;
      else if (patch.avatarUrl !== undefined) nextUser.avatarUrl = patch.avatarUrl;

      _store.setUser(nextUser);
      return true;
    } catch (e: any) {
      error.value = e?.message || tt("Profil güncellenemedi");
      throw e;
    } finally {
      saving.value = false;
    }
  }

  async function uploadAvatar(file: File) {
    const uid = user.value?.uid;
    if (!uid) throw new Error(tt("Oturum bulunamadı"));
    if (!$supabase) throw new Error(tt("Depolama hazır değil"));

    if (!ALLOWED_TYPES.includes(file.type)) {
      throw new Error(tt("Sadece JPG, PNG, WEBP veya GIF yükleyebilirsin"));
    }
    if (file.size > MAX_AVATAR_BYTES) {
      throw new Error(tt("Görsel en fazla 3 MB olabilir"));
    }

    error.value = "";
    uploading.value = true;
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${uid}/avatar_${Date.now()}.${ext}`;

      const { error: upErr } = await $supabase.storage
        .from(AVATAR_BUCKET)
        .upload(path, file, { upsert: true, contentType: file.type });

      if (upErr) throw upErr;

      const { data: urlData } = $supabase.storage
        .from(AVATAR_BUCKET)
        .getPublicUrl(path);

      if (!urlData?.publicUrl) throw new Error(tt("Avatar URL alınamadı"));

      await patchProfile({ avatarUrl: urlData.publicUrl });
      return urlData.publicUrl;
    } catch (e: any) {
      error.value = e?.message || tt("Avatar yüklenemedi");
      throw e;
    } finally {
      uploading.value = false;
    }
  }

  function avatarPathFromUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    const marker = `/object/public/${AVATAR_BUCKET}/`;
    const i = url.indexOf(marker);
    if (i === -1) return null;
    const path = decodeURIComponent(url.slice(i + marker.length).split("?")[0] || "");
    return path || null;
  }

  async function removeAvatar() {
    const uid = user.value?.uid;
    const path = avatarPathFromUrl(avatarSrc.value);

    await patchProfile({ avatarUrl: null });

    if ($supabase && path && uid && path.startsWith(`${uid}/`)) {
      try {
        await $supabase.storage.from(AVATAR_BUCKET).remove([path]);
      } catch {
        /* profil zaten temiz — storage silme opsiyonel */
      }
    }
  }

  return {
    user,
    displayName,
    avatarSrc,
    yearlyGameGoal,
    monthlyGameGoal,
    activityPublic,
    discoverPrivacy,
    saving,
    uploading,
    error,
    patchProfile,
    uploadAvatar,
    removeAvatar,
  };
}
