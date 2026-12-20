<script setup lang="ts">
import { deleteField, doc, serverTimestamp, updateDoc } from "firebase/firestore";
import PanelUserAvatar from "~/components/panel/PanelUserAvatar.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import store from "~/store/store";
import { desktopApp } from "~/utils/desktop/desktopApp";
import { NOTIFY_GROUPS, notifyOff, setNotify, type NotifyGroup } from "~/utils/desktop/desktopNotify";
import { savePrivateProfile } from "~/utils/auth/privateProfile";
import { isStrongPassword } from "~/utils/auth/passwordPolicy";
import AuthPasswordRules from "~/components/auth/AuthPasswordRules.vue";
import { startSteamOpenIdLink } from "~/utils/platforms/steamOpenId";
import { useFirebaseAuth } from "~/composables/auth/useFirebaseAuth";
import { usePlatformImport } from "~/composables/platforms/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { $auth, $firestore } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const { wide, setWide } = useWideLayout();

/** Sekme adreste durur → "platform bağla" bağlantıları doğru yere açılır */
const TABS = [
  { id: "account", icon: "mdi-account-outline" },
  { id: "platforms", icon: "mdi-gamepad-variant-outline" },
  { id: "settings", icon: "mdi-tune-variant" },
] as const;
/** Windows bildirimi ayarları: yalnızca masaüstü uygulamasında görünür, o bilgisayarda saklanır */
const inDesktopApp = !!desktopApp();
const DESKTOP_NOTIFY: Record<NotifyGroup, string> = {
  message: tt("Yeni mesaj"),
  live: tt("Arkadaşım oyuna girince"),
  friend: tt("Arkadaşlık istekleri"),
  quiz: tt("Quiz davetleri"),
  badge: tt("Kazandığım rozetler"),
  suggestion: tt("Önerilerime gelen cevaplar"),
};
const desktopNotifyOff = ref(inDesktopApp ? notifyOff() : []);
function onDesktopNotifyChange(g: NotifyGroup, e: Event) {
  setNotify(g, (e.target as HTMLInputElement).checked);
  desktopNotifyOff.value = notifyOff();
}
const route = useRoute();
const tab = computed(() => TABS.find((x) => x.id === route.query.tab)?.id || "account");
watch(tab, () => {
  okMsg.value = "";
  localError.value = "";
});
const {
  user,
  displayName,
  avatarSrc,
  activityPublic,
  discoverPrivacy,
  saving,
  uploading,
  error,
  patchProfile,
  uploadAvatar,
  removeAvatar,
} = useUserProfile();
const privacyBusy = ref(false);
/** Yüklenmiş özel avatar — varsa yan butonlar gizlenir, hover ikonları kullanılır */
const hasCustomAvatar = computed(() =>
  Boolean(String(user.value?.avatarUrl || "").trim())
);

/** Başkalarının gördüğü genel profil sayfası */
const publicProfileTo = computed(() => {
  const uid = String(user.value?.uid || _store.user?.uid || "").trim();
  return uid ? `/oyuncu/${uid}` : "";
});

useSeoMeta({
  title: () => `${tx("panel.account.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const firstName = ref("");
const lastName = ref("");
const phone = ref("");
const username = ref("");
const fileInput = ref<HTMLInputElement | null>(null);
const okMsg = ref("");
const localError = ref("");

/* --- Şifre değiştirme --- */
const {
  changePassword,
  sendPasswordReset,
  hasPasswordProvider,
  pending: pwPending,
  error: pwAuthError,
} = useFirebaseAuth();
const canChangePassword = ref(false);
const pwCurrent = ref("");
const pwNew = ref("");
const pwConfirm = ref("");
const pwShow = ref(false);
const pwOk = ref("");
const pwErr = ref("");
const pwResetBusy = ref(false);
const pwResetMsg = ref("");

const epicImp = usePlatformImport("epic");
const nintendoImp = usePlatformImport("nintendo");
const epicBusy = ref(false);
const nintendoBusy = ref(false);

const epicLinked = computed(
  () =>
    epicImp.games.value.length > 0 ||
    !!epicImp.connection.value ||
    !!epicImp.status.value?.connection
);
const nintendoLinked = computed(
  () =>
    nintendoImp.games.value.length > 0 ||
    !!nintendoImp.connection.value ||
    !!nintendoImp.status.value?.connection
);

onMounted(() => {
  canChangePassword.value = hasPasswordProvider();
  void Promise.all([
    epicImp.load(),
    epicImp.loadStatus(),
    nintendoImp.load(),
    nintendoImp.loadStatus(),
  ]);
});

async function onChangePassword() {
  pwOk.value = "";
  pwErr.value = "";
  pwResetMsg.value = "";
  if (!pwCurrent.value) {
    pwErr.value = tx("panel.account.password.required");
    return;
  }
  if (!isStrongPassword(pwNew.value)) {
    pwErr.value = tx("panel.account.password.tooShort");
    return;
  }
  if (pwNew.value !== pwConfirm.value) {
    pwErr.value = tx("panel.account.password.mismatch");
    return;
  }
  if (pwNew.value === pwCurrent.value) {
    pwErr.value = tx("panel.account.password.same");
    return;
  }
  try {
    await changePassword(pwCurrent.value, pwNew.value);
    pwOk.value = tx("panel.account.password.saved");
    pwCurrent.value = "";
    pwNew.value = "";
    pwConfirm.value = "";
  } catch (e: any) {
    pwErr.value = pwAuthError.value || e?.message || "";
  }
}

async function onForgotPassword() {
  const email = String(user.value?.email || "").trim();
  if (!email) return;
  pwOk.value = "";
  pwErr.value = "";
  pwResetMsg.value = "";
  pwResetBusy.value = true;
  try {
    await sendPasswordReset(email);
    pwResetMsg.value = tx("panel.account.password.forgotSent");
  } catch (e: any) {
    pwErr.value = pwAuthError.value || e?.message || "";
  } finally {
    pwResetBusy.value = false;
  }
}

const steamId = computed(() => String(user.value?.steamId || "").trim());
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));
const steamAutoAddCompleted = computed(() =>
  Boolean(user.value?.steamAutoAddCompleted)
);
const steamBusy = ref(false);
const steamSummary = ref<{
  personaname?: string;
  avatarfull?: string;
  gameextrainfo?: string;
  personastate?: number;
} | null>(null);
const steamSummaryError = ref("");

const youtubeChannelId = computed(() =>
  String(user.value?.youtubeChannelId || "").trim()
);
const youtubeLinked = computed(() => youtubeChannelId.value.startsWith("UC"));
const youtubeBusy = ref(false);

const xboxXuid = computed(() => String(user.value?.xboxXuid || "").trim());
const xboxLinked = computed(() => Boolean(xboxXuid.value));
const xboxBusy = ref(false);

const psnOnlineId = computed(() =>
  String(user.value?.psnOnlineId || "").trim()
);
const psnLinked = computed(() => Boolean(psnOnlineId.value));
const psnBusy = ref(false);
const psnLinkCode = ref("");
/** 0 = kapalı, 1 = giriş, 2 = kod al, 3 = yapıştır */
const psnWizardStep = ref(0);

/** playstation.com'daki "Giriş yap" düğmesinin adresi (eski /ac/sign-in/ artık 404) */
const PSN_LOGIN_URL =
  "https://web.np.playstation.com/api/session/v1/signin?redirect_uri=https%3A%2F%2Fio.playstation.com%2Fcentral%2Fauth%2Flogin%3FpostSignInURL%3Dhttps%253A%252F%252Fwww.playstation.com%252F%26cancelURL%3Dhttps%253A%252F%252Fwww.playstation.com%252F&smcid=web%3Apdc";
const PSN_CODE_URL = "https://ca.account.sony.com/api/v1/ssocookie";

function normalizePsnLinkCode(raw: string) {
  const t = String(raw || "").trim();
  if (!t) return "";
  try {
    const j = JSON.parse(t);
    if (j?.npsso) return String(j.npsso).trim();
  } catch {
    /* plain token */
  }
  const m = t.match(/"npsso"\s*:\s*"([^"]+)"/i);
  if (m?.[1]) return m[1].trim();
  return t.replace(/^["']|["']$/g, "").trim();
}

function openPsnLogin() {
  window.open(PSN_LOGIN_URL, "_blank", "noopener,noreferrer");
  psnWizardStep.value = 2;
}

function openPsnCodePage() {
  window.open(PSN_CODE_URL, "_blank", "noopener,noreferrer");
  psnWizardStep.value = 3;
}

/** Masaüstü uygulaması: Sony penceresi açılır, kod kendiliğinden gelir; kopyala-yapıştır yok */
async function connectPsnDesktop() {
  psnBusy.value = true;
  localError.value = "";
  const code = await desktopApp()!
    .psnLogin()
    .catch(() => null)
    .finally(() => (psnBusy.value = false));
  if (!code) return;
  psnLinkCode.value = code;
  await connectPsn();
  psnLinkCode.value = "";
}

function startPsnWizard() {
  if (desktopApp()) return void connectPsnDesktop();
  psnLinkCode.value = "";
  psnWizardStep.value = 1;
}

function cancelPsnWizard() {
  psnWizardStep.value = 0;
  psnLinkCode.value = "";
}

watch(
  user,
  (u) => {
    if (!u) return;
    firstName.value = u.firstName || "";
    lastName.value = u.lastName || "";
    phone.value = u.phone || "";
    username.value = u.username || "";
  },
  { immediate: true }
);

async function loadSteamSummary() {
  steamSummary.value = null;
  steamSummaryError.value = "";
  if (!steamLinked.value) return;

  try {
    const res = await $fetch<{
      success: boolean;
      data: typeof steamSummary.value;
    }>("/api/steam/player-summary", {
      query: { steamId: steamId.value },
    });
    steamSummary.value = res?.data || null;
  } catch {
    steamSummaryError.value = tx("panel.account.steam.loadFail");
  }
}

watch(
  steamId,
  () => {
    loadSteamSummary();
  },
  { immediate: true }
);

function normalizeUsernameSuggestion(raw: string) {
  return String(raw || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/\s+/g, "_")
    .slice(0, 32);
}

const usernameSuggestions = computed(() => {
  const rows: Array<{ key: string; value: string; label: string }> = [];
  const seen = new Set<string>();

  const push = (key: string, raw: string, label: string) => {
    const value = normalizeUsernameSuggestion(raw);
    if (!value) return;
    const id = value.toLocaleLowerCase("tr");
    if (seen.has(id)) return;
    seen.add(id);
    rows.push({ key, value, label });
  };

  if (steamLinked.value) {
    push(
      "steam",
      String(steamSummary.value?.personaname || ""),
      "Steam"
    );
  }
  if (psnLinked.value) {
    push("psn", psnOnlineId.value, "PlayStation");
  }
  if (youtubeLinked.value) {
    const custom = String(user.value?.youtubeCustomUrl || "").trim();
    const title = String(user.value?.youtubeTitle || "").trim();
    push("youtube", custom || title, "YouTube");
  }
  if (xboxLinked.value) {
    push("xbox", String(user.value?.xboxGamertag || ""), "Xbox");
  }

  return rows;
});

function applyUsernameSuggestion(value: string) {
  username.value = normalizeUsernameSuggestion(value);
}

async function disconnectEpic() {
  if (!epicLinked.value || epicBusy.value) return;
  epicBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await epicImp.disconnect();
    okMsg.value = tx("panel.account.epic.unlinked");
  } catch {
    localError.value = tx("panel.account.epic.unlinkFail");
  } finally {
    epicBusy.value = false;
  }
}

async function disconnectNintendo() {
  if (!nintendoLinked.value || nintendoBusy.value) return;
  nintendoBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await nintendoImp.disconnect();
    okMsg.value = tx("panel.account.nintendo.unlinked");
  } catch {
    localError.value = tx("panel.account.nintendo.unlinkFail");
  } finally {
    nintendoBusy.value = false;
  }
}

function connectSteam() {
  startSteamOpenIdLink("/auth/steam/callback");
}

async function onSteamAutoAddChange(e: Event) {
  const uid = user.value?.uid;
  if (!uid || !$firestore) return;
  const checked = Boolean((e.target as HTMLInputElement)?.checked);
  steamBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await updateDoc(doc($firestore, "registered_users", uid), {
      steamAutoAddCompleted: checked,
      updatedAt: serverTimestamp(),
    });
    _store.setUser({
      ..._store.user,
      steamAutoAddCompleted: checked,
    });
    okMsg.value = checked
      ? tx("panel.account.steam.autoAddOn")
      : tx("panel.account.steam.autoAddOff");
  } catch {
    localError.value = tx("panel.account.steam.autoAddFail");
  } finally {
    steamBusy.value = false;
  }
}

function connectYoutube() {
  const uid = user.value?.uid;
  if (!uid) return;
  window.location.href = `/api/youtube/oauth/start?uid=${encodeURIComponent(uid)}`;
}

function connectXbox() {
  const uid = user.value?.uid;
  if (!uid) return;
  window.location.href = `/api/xbox/oauth/start?uid=${encodeURIComponent(uid)}`;
}

async function disconnectXbox() {
  const uid = user.value?.uid;
  if (!uid || !$firestore || !xboxLinked.value) return;

  xboxBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await savePrivateProfile($auth?.currentUser, {
      xboxAccessToken: null,
      xboxRefreshToken: null,
      xboxTokenExpiresAt: null,
    });
    await updateDoc(doc($firestore, "registered_users", uid), {
      xboxXuid: deleteField(),
      xboxGamertag: deleteField(),
      xboxGamerpic: deleteField(),
      xboxGamerscore: deleteField(),
      xboxLinkedAt: deleteField(),
      xboxShowcase: deleteField(),
      xboxShowcaseAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
    const next = { ...user.value } as Record<string, unknown>;
    for (const k of [
      "xboxXuid",
      "xboxGamertag",
      "xboxGamerpic",
      "xboxGamerscore",
      "xboxAccessToken",
      "xboxRefreshToken",
      "xboxTokenExpiresAt",
      "xboxLinkedAt",
      "xboxShowcase",
      "xboxShowcaseAt",
    ]) {
      delete next[k];
    }
    _store.setUser(next);
    okMsg.value = tx("panel.account.xbox.unlinked");
  } catch (err: any) {
    localError.value = err?.message || tx("panel.account.xbox.unlinkFail");
  } finally {
    xboxBusy.value = false;
  }
}

async function disconnectYoutube() {
  const uid = user.value?.uid;
  if (!uid || !$firestore || !youtubeLinked.value) return;

  youtubeBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await savePrivateProfile($auth?.currentUser, {
      youtubeAccessToken: null,
      youtubeRefreshToken: null,
      youtubeTokenExpiresAt: null,
    });
    await updateDoc(doc($firestore, "registered_users", uid), {
      youtubeChannelId: deleteField(),
      youtubeTitle: deleteField(),
      youtubeCustomUrl: deleteField(),
      youtubeThumb: deleteField(),
      youtubeSubscriberCount: deleteField(),
      youtubeViewCount: deleteField(),
      youtubeVideoCount: deleteField(),
      youtubeLinkedAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
    const next = { ...user.value } as Record<string, unknown>;
    for (const k of [
      "youtubeChannelId",
      "youtubeTitle",
      "youtubeCustomUrl",
      "youtubeThumb",
      "youtubeSubscriberCount",
      "youtubeViewCount",
      "youtubeVideoCount",
      "youtubeAccessToken",
      "youtubeRefreshToken",
      "youtubeTokenExpiresAt",
      "youtubeLinkedAt",
    ]) {
      delete next[k];
    }
    _store.setUser(next);
    okMsg.value = tx("panel.account.youtube.unlinked");
  } catch (err: any) {
    localError.value = err?.message || tx("panel.account.youtube.unlinkFail");
  } finally {
    youtubeBusy.value = false;
  }
}

async function disconnectSteam() {
  const uid = user.value?.uid;
  if (!uid || !$firestore || !steamLinked.value) return;

  steamBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await updateDoc(doc($firestore, "registered_users", uid), {
      steamId: deleteField(),
      updatedAt: serverTimestamp(),
    });
    const next = { ...user.value } as Record<string, unknown>;
    delete next.steamId;
    _store.setUser(next);
    steamSummary.value = null;
    okMsg.value = tx("panel.account.steam.unlinked");
  } catch (err: any) {
    localError.value = err?.message || tx("panel.account.steam.unlinkFail");
  } finally {
    steamBusy.value = false;
  }
}

async function connectPsn() {
  const uid = user.value?.uid;
  const npsso = normalizePsnLinkCode(psnLinkCode.value);
  if (!uid || !$firestore || !npsso) return;

  psnBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    const res = await $fetch<{
      success: boolean;
      data?: {
        onlineId?: string;
        accountId?: string | null;
        avatarUrl?: string | null;
        isPlus?: boolean;
        trophySummary?: {
          level?: number;
          progress?: number;
          earnedTrophies?: {
            bronze?: number;
            silver?: number;
            gold?: number;
            platinum?: number;
          };
        } | null;
        presence?: {
          gameName?: string | null;
          onlineStatus?: string | null;
        } | null;
        accessToken?: string;
        refreshToken?: string;
        expiresAt?: number;
        refreshTokenExpiresAt?: number;
      };
    }>("/api/psn/link", {
      method: "POST",
      body: { npsso },
    });

    const d = res?.data;
    if (!d?.onlineId || !d.accessToken) {
      throw new Error(tx("panel.account.psn.linkFail"));
    }

    await updateDoc(doc($firestore, "registered_users", uid), {
      psnOnlineId: d.onlineId,
      psnAccountId: d.accountId || null,
      psnAvatarUrl: d.avatarUrl
        ? String(d.avatarUrl).replace(/^http:\/\//i, "https://")
        : null,
      psnIsPlus: Boolean(d.isPlus),
      psnTrophyLevel: Number(d.trophySummary?.level || 0),
      psnTrophyProgress: Number(d.trophySummary?.progress || 0),
      psnEarnedTrophies: d.trophySummary?.earnedTrophies || null,
      psnLinkedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const priv = await savePrivateProfile($auth?.currentUser, {
      psnAccessToken: d.accessToken,
      psnRefreshToken: d.refreshToken || null,
      psnTokenExpiresAt: d.expiresAt || null,
      psnRefreshTokenExpiresAt: d.refreshTokenExpiresAt || null,
    });

    _store.setUser({
      ..._store.user,
      psnOnlineId: d.onlineId,
      psnAccountId: d.accountId || null,
      psnAvatarUrl: d.avatarUrl
        ? String(d.avatarUrl).replace(/^http:\/\//i, "https://")
        : null,
      psnIsPlus: Boolean(d.isPlus),
      psnTrophyLevel: Number(d.trophySummary?.level || 0),
      psnTrophyProgress: Number(d.trophySummary?.progress || 0),
      psnEarnedTrophies: d.trophySummary?.earnedTrophies || null,
      ...priv,
    });

    psnLinkCode.value = "";
    psnWizardStep.value = 0;
    okMsg.value = tx("panel.account.psn.linked").replace(
      "{id}",
      d.onlineId
    );
  } catch (err: any) {
    localError.value =
      err?.data?.message || err?.message || tx("panel.account.psn.linkFail");
  } finally {
    psnBusy.value = false;
  }
}

async function disconnectPsn() {
  const uid = user.value?.uid;
  if (!uid || !$firestore || !psnLinked.value) return;

  psnBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    await savePrivateProfile($auth?.currentUser, {
      psnAccessToken: null,
      psnRefreshToken: null,
      psnTokenExpiresAt: null,
      psnRefreshTokenExpiresAt: null,
    });
    await updateDoc(doc($firestore, "registered_users", uid), {
      psnOnlineId: deleteField(),
      psnAccountId: deleteField(),
      psnAvatarUrl: deleteField(),
      psnIsPlus: deleteField(),
      psnTrophyLevel: deleteField(),
      psnTrophyProgress: deleteField(),
      psnEarnedTrophies: deleteField(),
      psnLinkedAt: deleteField(),
      updatedAt: serverTimestamp(),
    });
    const next = { ...user.value } as Record<string, unknown>;
    for (const k of [
      "psnOnlineId",
      "psnAccountId",
      "psnAvatarUrl",
      "psnIsPlus",
      "psnTrophyLevel",
      "psnTrophyProgress",
      "psnEarnedTrophies",
      "psnAccessToken",
      "psnRefreshToken",
      "psnTokenExpiresAt",
      "psnRefreshTokenExpiresAt",
      "psnLinkedAt",
    ]) {
      delete next[k];
    }
    _store.setUser(next);
    okMsg.value = tx("panel.account.psn.unlinked");
  } catch (err: any) {
    localError.value = err?.message || tx("panel.account.psn.unlinkFail");
  } finally {
    psnBusy.value = false;
  }
}

function pickFile() {
  fileInput.value?.click();
}

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;

  localError.value = "";
  okMsg.value = "";
  try {
    await uploadAvatar(file);
    okMsg.value = tx("panel.account.avatarSaved");
  } catch (err: any) {
    localError.value = err?.message || tx("panel.account.avatarFail");
  }
}

async function onRemoveAvatar() {
  localError.value = "";
  okMsg.value = "";
  try {
    await removeAvatar();
    okMsg.value = tx("panel.account.avatarRemoved");
  } catch (err: any) {
    localError.value = err?.message || tx("panel.account.avatarFail");
  }
}

async function onSave() {
  localError.value = "";
  okMsg.value = "";
  try {
    await patchProfile({
      firstName: firstName.value,
      lastName: lastName.value,
      phone: phone.value,
      username: username.value,
    });
    okMsg.value = tx("panel.account.saved");
  } catch (err: any) {
    localError.value = err?.message || error.value || tx("panel.account.saveFail");
  }
}

async function onActivityPublicChange(e: Event) {
  privacyBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    const checked = Boolean((e.target as HTMLInputElement)?.checked);
    await patchProfile({ activityPublic: checked });
    okMsg.value = checked
      ? tx("panel.account.activityPublicOn")
      : tx("panel.account.activityPublicOff");
  } catch (err: any) {
    localError.value =
      err?.message || error.value || tx("panel.account.saveFail");
  } finally {
    privacyBusy.value = false;
  }
}

type DiscoverPrivacyKey =
  | "discoverVisible"
  | "discoverShowLive"
  | "discoverShowLists"
  | "discoverShowPlatforms";

/** Bildirim tercihleri — alan yoksa açık sayılır */
const notifyFriendLive = computed(
  () => (user.value as any)?.notifyFriendLive !== false
);

async function onNotifyPrefChange(key: "notifyFriendLive", e: Event) {
  privacyBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    const checked = Boolean((e.target as HTMLInputElement)?.checked);
    await patchProfile({ [key]: checked });
    okMsg.value = tx("panel.account.notify.saved");
  } catch (err: any) {
    localError.value =
      err?.message || error.value || tx("panel.account.saveFail");
  } finally {
    privacyBusy.value = false;
  }
}

/**
 * Bitirme durumu: süre her zaman esas (kapatılamaz). İsteğe bağlı olarak bitişi gösteren
 * başarımlar da kullanılır; bilinen bir bitiş başarımı yoksa yine süre esas alınır.
 */
const completionUseAchievements = computed(
  () => Boolean((user.value as any)?.completionUseAchievements)
);
async function onCompletionModeChange(e: Event) {
  privacyBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    const checked = Boolean((e.target as HTMLInputElement)?.checked);
    await patchProfile({ completionUseAchievements: checked });
    okMsg.value = tx("panel.account.completion.saved");
  } catch (err: any) {
    localError.value =
      err?.message || error.value || tx("panel.account.saveFail");
  } finally {
    privacyBusy.value = false;
  }
}

async function onDiscoverPrivacyChange(key: DiscoverPrivacyKey, e: Event) {
  privacyBusy.value = true;
  localError.value = "";
  okMsg.value = "";
  try {
    const checked = Boolean((e.target as HTMLInputElement)?.checked);
    await patchProfile({ [key]: checked });
    okMsg.value = tx("panel.account.discover.saved");
  } catch (err: any) {
    localError.value =
      err?.message || error.value || tx("panel.account.saveFail");
  } finally {
    privacyBusy.value = false;
  }
}
</script>

<template>
  <div class="account-page">
    <header class="account-hero">
      <div class="account-hero__top">
        <div class="account-hero__copy">
          <h1 class="account-hero__title">{{ tx("panel.account.title") }}</h1>
          <p class="account-hero__sub">{{ tx("panel.account.subtitle") }}</p>
        </div>
      </div>
    </header>

    <nav class="account-tabs" :aria-label="tx('panel.account.title')">
      <NuxtLink
        v-for="x in TABS"
        :key="x.id"
        :to="{ query: x.id === 'account' ? {} : { tab: x.id } }"
        replace
        class="account-tab"
        :class="{ 'account-tab--on': tab === x.id }"
        :aria-current="tab === x.id ? 'page' : undefined"
      >
        <v-icon :icon="x.icon" size="18" aria-hidden="true" />
        {{ tx(`panel.account.tab.${x.id}`) }}
      </NuxtLink>
    </nav>

    <template v-if="tab === 'account'">
    <section class="account-card account-card--avatar">
      <div class="account-avatar-row">
        <div
          class="account-avatar-wrap"
          :class="{ 'account-avatar-wrap--busy': uploading }"
        >
          <PanelUserAvatar :src="avatarSrc" :name="displayName" :size="88" />
          <div class="account-avatar-overlay" aria-hidden="false">
            <button
              type="button"
              class="account-avatar-tool"
              :disabled="uploading"
              :title="tx('panel.account.changeAvatar')"
              :aria-label="tx('panel.account.changeAvatar')"
              @click="pickFile"
            >
              <v-icon
                :icon="uploading ? 'mdi-loading' : 'mdi-camera-outline'"
                size="20"
                :class="{ 'account-avatar-tool__spin': uploading }"
              />
            </button>
            <button
              v-if="hasCustomAvatar"
              type="button"
              class="account-avatar-tool account-avatar-tool--danger"
              :disabled="uploading || saving"
              :title="tx('panel.account.removeAvatar')"
              :aria-label="tx('panel.account.removeAvatar')"
              @click="onRemoveAvatar"
            >
              <v-icon icon="mdi-trash-can-outline" size="20" />
            </button>
          </div>
        </div>
        <div class="account-avatar-copy">
          <h2>{{ displayName }}</h2>
          <p>{{ user?.email }}</p>
          <div class="account-avatar-actions">
            <button
              v-if="!hasCustomAvatar"
              type="button"
              class="account-btn account-btn--primary"
              :disabled="uploading"
              @click="pickFile"
            >
              {{
                uploading
                  ? tx("panel.account.uploading")
                  : tx("panel.account.changeAvatar")
              }}
            </button>
            <PanelPlayerCardButton />
          </div>
          <p class="account-hint">{{ tx("panel.account.avatarHint") }}</p>
        </div>
        <div class="account-avatar-links">
          <NuxtLink
            v-if="publicProfileTo"
            :to="publicProfileTo"
            class="account-btn account-btn--ghost account-btn--preview-sm"
            :title="tx('panel.account.previewProfileHint')"
          >
            <v-icon icon="mdi-eye-outline" size="16" />
            {{ tx("panel.account.previewProfile") }}
          </NuxtLink>
        </div>
      </div>
      <input
        ref="fileInput"
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        class="sr-only"
        @change="onFileChange"
      />
    </section>

    <section class="account-card">
      <h2 class="account-card__title">{{ tx("panel.account.personal") }}</h2>

      <form class="account-form" @submit.prevent="onSave">
        <div class="account-grid">
          <label class="account-field">
            <span>{{ tx("panel.account.firstName") }}</span>
            <input v-model="firstName" type="text" autocomplete="given-name" />
          </label>
          <label class="account-field">
            <span>{{ tx("panel.account.lastName") }}</span>
            <input v-model="lastName" type="text" autocomplete="family-name" />
          </label>
          <div class="account-field">
            <span>{{ tx("panel.account.username") }}</span>
            <input v-model="username" type="text" autocomplete="username" />
            <div
              v-if="usernameSuggestions.length"
              class="account-username-suggestions"
            >
              <small>{{ tx("panel.account.usernameSuggest") }}</small>
              <div class="account-username-suggestions__list">
                <button
                  v-for="s in usernameSuggestions"
                  :key="s.key"
                  type="button"
                  class="account-username-chip"
                  :class="{
                    'account-username-chip--on':
                      username.trim().toLocaleLowerCase('tr') ===
                      s.value.toLocaleLowerCase('tr'),
                  }"
                  :title="s.label"
                  @click="applyUsernameSuggestion(s.value)"
                >
                  <v-icon
                    :icon="
                      s.key === 'steam'
                        ? 'mdi-steam'
                        : s.key === 'psn'
                          ? 'mdi-sony-playstation'
                          : s.key === 'xbox'
                            ? 'mdi-microsoft-xbox'
                            : 'mdi-youtube'
                    "
                    size="15"
                  />
                  <em>{{ s.label }}</em>
                  <strong>{{ s.value }}</strong>
                </button>
              </div>
            </div>
          </div>
          <label class="account-field">
            <span>{{ tx("panel.account.phone") }}</span>
            <input
              v-model="phone"
              type="tel"
              autocomplete="tel"
              placeholder="+90 5xx xxx xx xx"
            />
          </label>
          <label class="account-field account-field--full">
            <span>{{ tx("panel.account.email") }}</span>
            <input :value="user?.email || ''" type="email" disabled />
          </label>
        </div>

        <p v-if="okMsg" class="account-msg account-msg--ok">{{ okMsg }}</p>
        <p v-if="localError" class="account-msg account-msg--err">{{ localError }}</p>

        <div class="account-form__foot">
          <button type="submit" class="account-btn account-btn--primary" :disabled="saving">
            {{ saving ? tx("panel.account.saving") : tx("panel.account.save") }}
          </button>
        </div>
      </form>
    </section>

    <section class="account-card">
      <h2 class="account-card__title">{{ tx("panel.account.password.title") }}</h2>

      <p v-if="!canChangePassword" class="account-pw-note">
        {{ tx("panel.account.password.googleOnly") }}
      </p>

      <form v-else class="account-form" @submit.prevent="onChangePassword">
        <p class="account-pw-note">{{ tx("panel.account.password.hint") }}</p>
        <div class="account-grid">
          <label class="account-field account-field--full">
            <span>{{ tx("panel.account.password.current") }}</span>
            <input
              v-model="pwCurrent"
              :type="pwShow ? 'text' : 'password'"
              autocomplete="current-password"
            />
          </label>
          <label class="account-field">
            <span>{{ tx("panel.account.password.new") }}</span>
            <input
              v-model="pwNew"
              :type="pwShow ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="8"
            />
          </label>
          <label class="account-field">
            <span>{{ tx("panel.account.password.confirm") }}</span>
            <input
              v-model="pwConfirm"
              :type="pwShow ? 'text' : 'password'"
              autocomplete="new-password"
              minlength="8"
            />
          </label>
        </div>

        <AuthPasswordRules v-if="pwNew" :password="pwNew" />

        <label class="account-pw-show">
          <input v-model="pwShow" type="checkbox" />
          {{ tx("auth.password.show") }}
        </label>

        <p v-if="pwOk" class="account-msg account-msg--ok">{{ pwOk }}</p>
        <p v-if="pwResetMsg" class="account-msg account-msg--ok">{{ pwResetMsg }}</p>
        <p v-if="pwErr" class="account-msg account-msg--err">{{ pwErr }}</p>

        <div class="account-form__foot account-pw-foot">
          <button
            type="submit"
            class="account-btn account-btn--primary"
            :disabled="pwPending"
          >
            {{
              pwPending
                ? tx("panel.account.password.saving")
                : tx("panel.account.password.save")
            }}
          </button>
          <button
            type="button"
            class="account-btn account-btn--ghost"
            :disabled="pwResetBusy"
            :title="tx('panel.account.password.forgotHint')"
            @click="onForgotPassword"
          >
            {{
              pwResetBusy
                ? tx("panel.account.password.forgotSending")
                : tx("panel.account.password.forgot")
            }}
          </button>
        </div>
      </form>
    </section>
    </template>

    <template v-else-if="tab === 'settings'">
    <PanelPreferencesCard class="account-card" />
    <section class="account-card">
      <h2 class="account-card__title">{{ tx("panel.account.privacy") }}</h2>
      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="activityPublic"
          :disabled="privacyBusy || saving"
          @change="onActivityPublicChange"
        />
        <span>
          <strong>{{ tx("panel.account.activityPublic") }}</strong>
          <small>{{ tx("panel.account.activityPublicHint") }}</small>
        </span>
      </label>

      <p class="account-privacy-lead">{{ tx("panel.account.discover.lead") }}</p>

      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="discoverPrivacy.visible"
          :disabled="privacyBusy || saving"
          @change="onDiscoverPrivacyChange('discoverVisible', $event)"
        />
        <span>
          <strong>{{ tx("panel.account.discover.visible") }}</strong>
          <small>{{ tx("panel.account.discover.visibleHint") }}</small>
        </span>
      </label>

      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="discoverPrivacy.showLive"
          :disabled="privacyBusy || saving || !discoverPrivacy.visible"
          @change="onDiscoverPrivacyChange('discoverShowLive', $event)"
        />
        <span>
          <strong>{{ tx("panel.account.discover.showLive") }}</strong>
          <small>{{ tx("panel.account.discover.showLiveHint") }}</small>
        </span>
      </label>

      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="discoverPrivacy.showLists"
          :disabled="privacyBusy || saving || !discoverPrivacy.visible"
          @change="onDiscoverPrivacyChange('discoverShowLists', $event)"
        />
        <span>
          <strong>{{ tx("panel.account.discover.showLists") }}</strong>
          <small>{{ tx("panel.account.discover.showListsHint") }}</small>
        </span>
      </label>

      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="discoverPrivacy.showPlatforms"
          :disabled="privacyBusy || saving || !discoverPrivacy.visible"
          @change="onDiscoverPrivacyChange('discoverShowPlatforms', $event)"
        />
        <span>
          <strong>{{ tx("panel.account.discover.showPlatforms") }}</strong>
          <small>{{ tx("panel.account.discover.showPlatformsHint") }}</small>
        </span>
      </label>
    </section>

    <section class="account-card account-card--view">
      <h2 class="account-card__title">{{ tx("panel.account.view.title") }}</h2>
      <label class="account-steam-auto">
        <input type="checkbox" :checked="wide" @change="setWide(($event.target as HTMLInputElement).checked)" />
        <span>
          <strong>{{ tx("panel.account.view.wide") }}</strong>
          <small>{{ tx("panel.account.view.wideHint") }}</small>
        </span>
      </label>
    </section>

    <section class="account-card">
      <h2 class="account-card__title">{{ tx("panel.account.notify.title") }}</h2>
      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="notifyFriendLive"
          :disabled="privacyBusy || saving"
          @change="onNotifyPrefChange('notifyFriendLive', $event)"
        />
        <span>
          <strong>{{ tx("panel.account.notify.friendLive") }}</strong>
          <small>{{ tx("panel.account.notify.friendLiveHint") }}</small>
        </span>
      </label>
    </section>

    <section v-if="inDesktopApp" class="account-card">
      <h2 class="account-card__title">{{ tt("Windows bildirimleri") }}</h2>
      <p class="account-privacy-lead">{{ tt("Bu ayar yalnızca bu bilgisayar için geçerli.") }}</p>
      <label v-for="g in NOTIFY_GROUPS" :key="g" class="account-steam-auto">
        <input type="checkbox" :checked="!desktopNotifyOff.includes(g)" @change="onDesktopNotifyChange(g, $event)" />
        <span><strong>{{ DESKTOP_NOTIFY[g] }}</strong></span>
      </label>
    </section>

    <section class="account-card">
      <h2 class="account-card__title">{{ tx("panel.account.completion.title") }}</h2>
      <p class="account-privacy-lead">{{ tx("panel.account.completion.lead") }}</p>
      <label class="account-steam-auto">
        <input type="checkbox" checked disabled />
        <span>
          <strong>{{ tx("panel.account.completion.time") }}</strong>
          <small>{{ tx("panel.account.completion.timeHint") }}</small>
        </span>
      </label>
      <label class="account-steam-auto">
        <input
          type="checkbox"
          :checked="completionUseAchievements"
          :disabled="privacyBusy || saving"
          @change="onCompletionModeChange"
        />
        <span>
          <strong>{{ tx("panel.account.completion.ach") }}</strong>
          <small>{{ tx("panel.account.completion.achHint") }}</small>
        </span>
      </label>
    </section>
    </template>

    <section v-else class="account-card account-card--platforms">
      <h2 class="account-card__title">{{ tx("panel.account.platforms") }}</h2>
      <p class="account-platforms__lead">{{ tx("panel.account.platformsLead") }}</p>
      <p class="account-platforms__guide">
        {{ tx("panel.steam.privacyGuideHint") }}
        <NuxtLink to="/rehber/steam-gizlilik">{{ tx("panel.steam.privacyGuide") }}</NuxtLink>
      </p>

      <article class="account-platform">
        <div class="account-platform__head">
          <span class="account-platform__icon" aria-hidden="true">
            <v-icon icon="mdi-steam" size="22" />
          </span>
          <div class="account-platform__meta">
            <strong>{{ tx("panel.account.steam.title") }}</strong>
            <small
              :class="
                steamLinked
                  ? 'account-platform__badge account-platform__badge--on'
                  : 'account-platform__badge'
              "
            >
              {{
                steamLinked
                  ? tx("panel.account.steam.connected")
                  : tx("panel.account.steam.notConnected")
              }}
            </small>
          </div>
        </div>

        <template v-if="steamLinked">
          <dl class="account-platform__facts">
            <div>
              <dt>{{ tx("panel.account.steam.id") }}</dt>
              <dd>{{ steamId }}</dd>
            </div>
            <div v-if="steamSummary?.personaname">
              <dt>{{ tx("panel.account.steam.persona") }}</dt>
              <dd>{{ steamSummary.personaname }}</dd>
            </div>
            <div>
              <dt>{{ tx("panel.account.steam.playing") }}</dt>
              <dd>
                {{
                  steamSummary?.gameextrainfo ||
                  tx("panel.account.steam.offline")
                }}
              </dd>
            </div>
          </dl>
          <p v-if="steamSummaryError" class="account-msg account-msg--err">
            {{ steamSummaryError }}
          </p>
          <label class="account-steam-auto">
            <input
              type="checkbox"
              :checked="steamAutoAddCompleted"
              :disabled="steamBusy"
              @change="onSteamAutoAddChange"
            />
            <span>
              <strong>{{ tx("panel.account.steam.autoAdd") }}</strong>
              <small>{{ tx("panel.account.steam.autoAddHint") }}</small>
            </span>
          </label>

          <div class="account-platform__actions">
            <button
              type="button"
              class="account-btn account-btn--ghost"
              :disabled="steamBusy"
              @click="disconnectSteam"
            >
              {{ tx("panel.account.steam.disconnect") }}
            </button>
          </div>
        </template>

        <div v-else class="account-platform__actions">
          <button
            type="button"
            class="account-btn account-btn--steam"
            @click="connectSteam"
          >
            <v-icon icon="mdi-steam" size="18" />
            {{ tx("panel.account.steam.connect") }}
          </button>
        </div>
      </article>

      <article class="account-platform account-platform--yt">
        <div class="account-platform__head">
          <span class="account-platform__icon account-platform__icon--yt" aria-hidden="true">
            <v-icon icon="mdi-youtube" size="22" />
          </span>
          <div class="account-platform__meta">
            <strong>{{ tx("panel.account.youtube.title") }}</strong>
            <small
              :class="
                youtubeLinked
                  ? 'account-platform__badge account-platform__badge--on'
                  : 'account-platform__badge'
              "
            >
              {{
                youtubeLinked
                  ? tx("panel.account.youtube.connected")
                  : tx("panel.account.youtube.notConnected")
              }}
            </small>
          </div>
        </div>

        <template v-if="youtubeLinked">
          <div v-if="user?.youtubeThumb" class="account-yt-row">
            <img
              :src="user.youtubeThumb"
              alt=""
              class="account-yt-av"
              referrerpolicy="no-referrer"
            />
            <div>
              <strong>{{ user.youtubeTitle || "YouTube" }}</strong>
              <small v-if="user.youtubeCustomUrl">{{ user.youtubeCustomUrl }}</small>
            </div>
          </div>
          <dl class="account-platform__facts">
            <div>
              <dt>{{ tx("panel.account.youtube.channelId") }}</dt>
              <dd>{{ youtubeChannelId }}</dd>
            </div>
            <div v-if="user?.youtubeSubscriberCount">
              <dt>{{ tx("panel.account.youtube.subs") }}</dt>
              <dd>{{ user.youtubeSubscriberCount }}</dd>
            </div>
            <div v-if="user?.youtubeViewCount">
              <dt>{{ tx("panel.account.youtube.views") }}</dt>
              <dd>{{ user.youtubeViewCount }}</dd>
            </div>
          </dl>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/youtube"
              class="account-btn account-btn--yt-link"
            >
              {{ tx("panel.account.youtube.openHub") }}
            </NuxtLink>
            <button
              type="button"
              class="account-btn account-btn--ghost"
              :disabled="youtubeBusy"
              @click="disconnectYoutube"
            >
              {{ tx("panel.account.youtube.disconnect") }}
            </button>
          </div>
        </template>

        <div v-else class="account-platform__actions">
          <button
            type="button"
            class="account-btn account-btn--youtube"
            @click="connectYoutube"
          >
            <v-icon icon="mdi-youtube" size="18" />
            {{ tx("panel.account.youtube.connect") }}
          </button>
        </div>
      </article>

      <article class="account-platform account-platform--xbox">
        <div class="account-platform__head">
          <span
            class="account-platform__icon account-platform__icon--xbox"
            aria-hidden="true"
          >
            <v-icon icon="mdi-microsoft-xbox" size="22" />
          </span>
          <div class="account-platform__meta">
            <strong>{{ tx("panel.account.xbox.title") }}</strong>
            <small
              :class="
                xboxLinked
                  ? 'account-platform__badge account-platform__badge--on'
                  : 'account-platform__badge'
              "
            >
              {{
                xboxLinked
                  ? tx("panel.account.xbox.connected")
                  : tx("panel.account.xbox.notConnected")
              }}
            </small>
          </div>
        </div>

        <template v-if="xboxLinked">
          <div class="account-yt-row">
            <img
              v-if="user?.xboxGamerpic"
              :src="user.xboxGamerpic"
              alt=""
              class="account-yt-av"
              referrerpolicy="no-referrer"
            />
            <div>
              <strong>{{ user?.xboxGamertag || "Xbox" }}</strong>
              <small v-if="user?.xboxGamerscore != null">
                {{ tx("panel.account.xbox.gamerscore") }}
                {{ user.xboxGamerscore }}
              </small>
            </div>
          </div>
          <p class="account-platforms__lead">
            {{ tx("panel.account.xbox.linkedHint") }}
          </p>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/xbox"
              class="account-btn account-btn--xbox-link"
            >
              {{ tx("panel.account.xbox.openHub") }}
            </NuxtLink>
            <button
              type="button"
              class="account-btn account-btn--ghost"
              :disabled="xboxBusy"
              @click="disconnectXbox"
            >
              {{ tx("panel.account.xbox.disconnect") }}
            </button>
          </div>
        </template>

        <template v-else>
          <p class="account-platforms__lead">
            {{ tx("panel.account.xbox.lead") }}
          </p>
          <div class="account-platform__actions">
            <button
              type="button"
              class="account-btn account-btn--xbox"
              @click="connectXbox"
            >
              <v-icon icon="mdi-microsoft-xbox" size="18" />
              {{ tx("panel.account.xbox.connect") }}
            </button>
          </div>
        </template>
      </article>

      <article class="account-platform account-platform--psn">
        <div class="account-platform__head">
          <span
            class="account-platform__icon account-platform__icon--psn"
            aria-hidden="true"
          >
            <v-icon icon="mdi-sony-playstation" size="22" />
          </span>
          <div class="account-platform__meta">
            <strong>{{ tx("panel.account.psn.title") }}</strong>
            <small
              :class="
                psnLinked
                  ? 'account-platform__badge account-platform__badge--on'
                  : 'account-platform__badge'
              "
            >
              {{
                psnLinked
                  ? tx("panel.account.psn.connected")
                  : tx("panel.account.psn.notConnected")
              }}
            </small>
          </div>
        </div>

        <template v-if="psnLinked">
          <div v-if="user?.psnAvatarUrl" class="account-yt-row">
            <img
              :src="String(user.psnAvatarUrl).replace(/^http:\/\//i, 'https://')"
              alt=""
              class="account-yt-av"
              referrerpolicy="no-referrer"
            />
            <div>
              <strong>{{ psnOnlineId }}</strong>
              <small v-if="user?.psnTrophyLevel">
                {{ tx("panel.account.psn.level") }}
                {{ user.psnTrophyLevel }}
              </small>
            </div>
          </div>
          <dl v-else class="account-platform__facts">
            <div>
              <dt>{{ tx("panel.account.psn.onlineId") }}</dt>
              <dd>{{ psnOnlineId }}</dd>
            </div>
          </dl>
          <p class="account-platforms__lead">
            {{ tx("panel.account.psn.linkedHint") }}
          </p>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/playstation"
              class="account-btn account-btn--psn-link"
            >
              {{ tx("panel.account.psn.openHub") }}
            </NuxtLink>
            <button
              type="button"
              class="account-btn account-btn--ghost"
              :disabled="psnBusy"
              @click="disconnectPsn"
            >
              {{ tx("panel.account.psn.disconnect") }}
            </button>
          </div>
        </template>

        <template v-else>
          <p class="account-platforms__lead">
            {{ tx("panel.account.psn.lead") }}
          </p>

          <div v-if="psnWizardStep === 0" class="account-platform__actions">
            <button
              type="button"
              class="account-btn account-btn--psn"
              :disabled="psnBusy"
              @click="startPsnWizard"
            >
              <v-icon icon="mdi-sony-playstation" size="18" />
              {{ psnBusy ? tx("panel.account.psn.linking") : tx("panel.account.psn.connect") }}
            </button>
          </div>

          <div v-else class="account-psn-wizard">
            <p class="account-psn-wizard__step">
              {{
                tx("panel.account.psn.wizardStep").replace(
                  "{n}",
                  String(psnWizardStep)
                )
              }}
            </p>

            <template v-if="psnWizardStep === 1">
              <p class="account-platforms__lead">
                {{ tx("panel.account.psn.wiz1Body") }}
              </p>
              <div class="account-platform__actions">
                <button
                  type="button"
                  class="account-btn account-btn--psn"
                  @click="openPsnLogin"
                >
                  {{ tx("panel.account.psn.wiz1Cta") }}
                </button>
                <button
                  type="button"
                  class="account-btn account-btn--ghost"
                  @click="psnWizardStep = 2"
                >
                  {{ tx("panel.account.psn.alreadyIn") }}
                </button>
                <button
                  type="button"
                  class="account-btn account-btn--ghost"
                  @click="cancelPsnWizard"
                >
                  {{ tx("panel.goals.cancel") }}
                </button>
              </div>
            </template>

            <template v-else-if="psnWizardStep === 2">
              <p class="account-platforms__lead">
                {{ tx("panel.account.psn.wiz2Body") }}
              </p>
              <div class="account-platform__actions">
                <button
                  type="button"
                  class="account-btn account-btn--psn"
                  @click="openPsnCodePage"
                >
                  {{ tx("panel.account.psn.wiz2Cta") }}
                </button>
                <button
                  type="button"
                  class="account-btn account-btn--ghost"
                  @click="psnWizardStep = 3"
                >
                  {{ tx("panel.account.psn.codeReady") }}
                </button>
                <button
                  type="button"
                  class="account-btn account-btn--ghost"
                  @click="cancelPsnWizard"
                >
                  {{ tx("panel.goals.cancel") }}
                </button>
              </div>
            </template>

            <form
              v-else
              class="account-psn-form"
              @submit.prevent="connectPsn"
            >
              <p class="account-platforms__lead">
                {{ tx("panel.account.psn.wiz3Body") }}
              </p>
              <label class="account-field account-field--full">
                <span>{{ tx("panel.account.psn.codeLabel") }}</span>
                <textarea
                  v-model="psnLinkCode"
                  rows="3"
                  autocomplete="off"
                  spellcheck="false"
                  :placeholder="tx('panel.account.psn.codePlaceholder')"
                />
              </label>
              <p class="account-platforms__guide">
                {{ tx("panel.account.psn.privacyNote") }}
              </p>
              <div class="account-platform__actions">
                <button
                  type="submit"
                  class="account-btn account-btn--psn"
                  :disabled="
                    psnBusy || normalizePsnLinkCode(psnLinkCode).length < 20
                  "
                >
                  {{
                    psnBusy
                      ? tx("panel.account.psn.linking")
                      : tx("panel.account.psn.submit")
                  }}
                </button>
                <button
                  type="button"
                  class="account-btn account-btn--ghost"
                  :disabled="psnBusy"
                  @click="cancelPsnWizard"
                >
                  {{ tx("panel.goals.cancel") }}
                </button>
              </div>
            </form>
          </div>
        </template>
      </article>

      <article class="account-platform account-platform--epic">
        <div class="account-platform__head">
          <span
            class="account-platform__icon account-platform__icon--epic"
            aria-hidden="true"
          >
            <v-icon :icon="EPIC_GAMES_ICON" size="22" />
          </span>
          <div class="account-platform__meta">
            <strong>{{ tx("panel.account.epic.title") }}</strong>
            <small
              :class="
                epicLinked
                  ? 'account-platform__badge account-platform__badge--on'
                  : 'account-platform__badge'
              "
            >
              {{
                epicLinked
                  ? tx("panel.account.epic.connected")
                  : tx("panel.account.epic.notConnected")
              }}
            </small>
          </div>
        </div>

        <template v-if="epicLinked">
          <dl class="account-platform__facts">
            <div>
              <dt>{{ tx("panel.account.epic.games") }}</dt>
              <dd>{{ epicImp.games.value.length }}</dd>
            </div>
            <div v-if="epicImp.connection.value?.deviceName">
              <dt>{{ tx("panel.account.epic.device") }}</dt>
              <dd>{{ epicImp.connection.value.deviceName }}</dd>
            </div>
          </dl>
          <p class="account-platforms__lead">
            {{ tx("panel.account.epic.linkedHint") }}
          </p>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/epic"
              class="account-btn account-btn--epic-link"
            >
              {{ tx("panel.account.epic.openHub") }}
            </NuxtLink>
            <button
              type="button"
              class="account-btn account-btn--ghost"
              :disabled="epicBusy || epicImp.loading.value"
              @click="disconnectEpic"
            >
              {{ tx("panel.account.epic.disconnect") }}
            </button>
          </div>
        </template>

        <template v-else>
          <p class="account-platforms__lead">
            {{ tx("panel.account.epic.lead") }}
          </p>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/epic"
              class="account-btn account-btn--epic"
            >
              <v-icon :icon="EPIC_GAMES_ICON" size="18" />
              {{ tx("panel.account.epic.connect") }}
            </NuxtLink>
          </div>
        </template>
      </article>

      <article class="account-platform account-platform--nintendo">
        <div class="account-platform__head">
          <span
            class="account-platform__icon account-platform__icon--nintendo"
            aria-hidden="true"
          >
            <v-icon icon="mdi-nintendo-switch" size="22" />
          </span>
          <div class="account-platform__meta">
            <strong>{{ tx("panel.account.nintendo.title") }}</strong>
            <small
              :class="
                nintendoLinked
                  ? 'account-platform__badge account-platform__badge--on'
                  : 'account-platform__badge'
              "
            >
              {{
                nintendoLinked
                  ? tx("panel.account.nintendo.connected")
                  : tx("panel.account.nintendo.notConnected")
              }}
            </small>
          </div>
        </div>

        <template v-if="nintendoLinked">
          <dl class="account-platform__facts">
            <div>
              <dt>{{ tx("panel.account.nintendo.games") }}</dt>
              <dd>{{ nintendoImp.games.value.length }}</dd>
            </div>
            <div v-if="nintendoImp.connection.value?.deviceName">
              <dt>{{ tx("panel.account.nintendo.device") }}</dt>
              <dd>{{ nintendoImp.connection.value.deviceName }}</dd>
            </div>
          </dl>
          <p class="account-platforms__lead">
            {{ tx("panel.account.nintendo.linkedHint") }}
          </p>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/nintendo"
              class="account-btn account-btn--nintendo-link"
            >
              {{ tx("panel.account.nintendo.openHub") }}
            </NuxtLink>
            <button
              type="button"
              class="account-btn account-btn--ghost"
              :disabled="nintendoBusy || nintendoImp.loading.value"
              @click="disconnectNintendo"
            >
              {{ tx("panel.account.nintendo.disconnect") }}
            </button>
          </div>
        </template>

        <template v-else>
          <p class="account-platforms__lead">
            {{ tx("panel.account.nintendo.lead") }}
          </p>
          <div class="account-platform__actions">
            <NuxtLink
              to="/dashboard/platforms/nintendo"
              class="account-btn account-btn--nintendo"
            >
              <v-icon icon="mdi-nintendo-switch" size="18" />
              {{ tx("panel.account.nintendo.connect") }}
            </NuxtLink>
          </div>
        </template>
      </article>
    </section>

    <!-- Hesap sekmesinde mesaj formun içinde; diğerlerinde kaydırsan da görünür -->
    <p
      v-if="tab !== 'account' && (okMsg || localError)"
      class="account-toast"
      :class="{ 'account-toast--err': !!localError }"
      role="status"
    >
      {{ localError || okMsg }}
    </p>
  </div>
</template>

<style scoped>
.account-page {
  width: 100%;
  max-width: min(max(44rem * var(--wide-k, 1), var(--wide-min, 0px)), 100%);
  margin: 0 auto;
  padding: 0.25rem 0 2rem;
  box-sizing: border-box;
  min-width: 0;
  overflow-x: clip;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}

/* Geniş görünüm: tek uzun sütun yerine iki sütun */
@media (min-width: 1700px) {
  :global(html.wide .account-page) {
    columns: 2;
    column-gap: 1.25rem;
  }
  :global(html.wide .account-hero),
  :global(html.wide .account-tabs),
  :global(html.wide .account-toast),
  :global(html.wide .account-card--platforms) {
    column-span: all;
  }
  :global(html.wide .account-card--platforms) {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.85rem;
    align-items: start;
  }
  :global(html.wide .account-card--platforms > :not(article)) {
    grid-column: 1 / -1;
    margin: 0;
  }
  :global(html.wide .account-card--platforms > article) {
    margin-top: 0 !important;
  }
  :global(html.wide .account-card) {
    break-inside: avoid;
  }
}
/* Dar ekranda zaten tam genişlik, ayar bir şey değiştirmez */
@media (max-width: 1023px) {
  .account-card--view {
    display: none;
  }
}

.account-hero {
  margin-bottom: 1.1rem;
}

.account-tabs {
  display: flex;
  gap: 0.35rem;
  margin-bottom: 1rem;
  padding: 0.3rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.08));
  border-radius: 0.95rem;
  background: var(--panel-card, #0c1220);
}
.account-tab {
  display: inline-flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-width: 0;
  min-height: 2.75rem;
  padding: 0.4rem 0.6rem;
  border-radius: 0.7rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  font-weight: 700;
  text-decoration: none;
  transition: background-color 0.2s ease, color 0.2s ease;
}
.account-tab:hover {
  color: var(--panel-text, #e8eef7);
}
.account-tab--on,
.account-tab--on:hover {
  background: var(--panel-accent, #69f0ae);
  color: var(--panel-accent-ink, #07140f);
}
.account-tab:focus-visible {
  outline: 2px solid var(--panel-accent, #69f0ae);
  outline-offset: 2px;
}
.account-toast {
  position: sticky;
  bottom: 1rem;
  z-index: 5;
  width: fit-content;
  max-width: 100%;
  margin: 0 auto;
  padding: 0.65rem 1rem;
  border-radius: 0.8rem;
  background: #0f5132;
  color: #eafff4;
  font-size: 0.85rem;
  font-weight: 700;
}
.account-toast--err {
  background: #8c1d2f;
  color: #fff;
}
@media (max-width: 520px) {
  /* Üç ad yan yana sığsın: ikon üstte, sekme kendi yazısından dar olamaz */
  .account-tabs {
    gap: 0.2rem;
  }
  .account-tab {
    flex: 1 0 auto;
    flex-direction: column;
    gap: 0.15rem;
    min-height: 3.4rem;
    padding-inline: 0.4rem;
    font-size: 0.78rem;
  }
  .account-toast {
    bottom: 5rem;
  }
}

.account-hero__top {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.85rem 1rem;
}

.account-hero__copy {
  min-width: 0;
  flex: 1 1 14rem;
}

.account-hero__title {
  margin: 0 0 0.4rem;
  font-size: clamp(1.45rem, 3vw, 1.85rem);
  font-weight: 800;
}

.account-btn--preview {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex-shrink: 0;
  text-decoration: none;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.account-btn--preview:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 22%, transparent);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 65%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.account-btn--preview-sm {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  text-decoration: none;
}

.account-hero__sub {
  margin: 0;
  font-size: 0.9rem;
  color: var(--panel-muted, #94a3b8);
  line-height: 1.5;
}

.account-card {
  margin-bottom: 1rem;
  padding: 1.25rem 1.3rem;
  border-radius: 1.1rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.08));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, none);
  box-sizing: border-box;
  max-width: 100%;
  min-width: 0;
  overflow: hidden;
}

@media (max-width: 520px) {
  .account-card {
    padding: 1rem 0.9rem;
    border-radius: 0.95rem;
  }

  .account-avatar-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .account-platform__head {
    flex-wrap: wrap;
  }

  .account-platform__actions {
    width: 100%;
  }

  .account-platform__actions .account-btn {
    width: 100%;
  }
}

.account-card__title {
  margin: 0 0 1rem;
  font-size: 0.95rem;
  font-weight: 800;
}

.account-avatar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.1rem;
}

.account-avatar-wrap {
  position: relative;
  flex-shrink: 0;
  width: 88px;
  height: 88px;
  border-radius: 999px;
  overflow: hidden;
}

.account-avatar-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  border-radius: inherit;
  background: color-mix(in srgb, rgb(4 7 13 / 0.62) var(--dk), rgb(255 255 255 / 0.62));
  opacity: 0;
  transition: opacity 0.15s ease;
  pointer-events: none;
}

.account-avatar-wrap:hover .account-avatar-overlay,
.account-avatar-wrap:focus-within .account-avatar-overlay,
.account-avatar-wrap--busy .account-avatar-overlay {
  opacity: 1;
  pointer-events: auto;
}

@media (hover: none) {
  .account-avatar-overlay {
    opacity: 1;
    pointer-events: auto;
    background: color-mix(in srgb, rgb(4 7 13 / 0.45) var(--dk), rgb(255 255 255 / 0.45));
  }
}

.account-avatar-tool {
  display: inline-grid;
  place-items: center;
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.22);
  background: color-mix(in srgb, rgb(12 18 32 / 0.9) var(--dk), rgb(255 255 255 / 0.9));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
}

.account-avatar-tool:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 55%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.account-avatar-tool--danger:hover:not(:disabled) {
  border-color: rgba(252, 165, 165, 0.55);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}

.account-avatar-tool:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.account-avatar-tool__spin {
  animation: account-avatar-spin 0.8s linear infinite;
}

@keyframes account-avatar-spin {
  to {
    transform: rotate(360deg);
  }
}

.account-avatar-copy {
  min-width: 0;
  flex: 1;
  max-width: 100%;
}

.account-avatar-copy h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-avatar-copy > p {
  margin: 0.2rem 0 0;
  font-size: 0.82rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-avatar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.65rem;
}

/* Geniş kartta sağ üstte, dar ekranda altta tam genişlik */
.account-avatar-links {
  align-self: flex-start;
}
@media (max-width: 700px) {
  .account-avatar-links {
    width: 100%;
  }
  .account-avatar-links > .account-btn {
    display: flex;
    justify-content: center;
  }
}

.account-avatar-copy .account-hint {
  margin-top: 0.55rem;
  white-space: normal;
}
@media (max-width: 520px) {
  .account-avatar-row .account-avatar-copy {
    flex: 1 0 100%;
    text-align: center;
  }
  .account-avatar-actions {
    justify-content: center;
  }
}

.account-hint {
  margin: 0.65rem 0 0;
  font-size: 0.72rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.account-form {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.account-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.85rem;
}

@media (min-width: 640px) {
  .account-grid {
    grid-template-columns: 1fr 1fr;
  }

  .account-field--full {
    grid-column: 1 / -1;
  }
}

.account-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
  min-width: 0;
}

.account-field input {
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
  border-radius: 0.75rem;
  background: var(--panel-soft, rgb(0 0 0 / 0.25));
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 600;
  padding: 0.7rem 0.85rem;
  outline: none;
}

.account-field input:focus {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  box-shadow: 0 0 0 3px var(--panel-icon-bg, rgb(105 240 174 / 0.12));
}

.account-pw-note {
  margin: 0 0 0.85rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.84rem;
  font-weight: 600;
  line-height: 1.5;
}

.account-pw-show {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.75rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
  font-weight: 650;
  cursor: pointer;
}

.account-pw-show input {
  accent-color: var(--panel-accent, #69f0ae);
}

.account-pw-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.account-field input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.account-username-suggestions {
  display: grid;
  gap: 0.4rem;
  margin-top: 0.15rem;
}

.account-username-suggestions small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.72rem;
  font-weight: 650;
}

.account-username-suggestions__list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.account-username-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 1.9rem;
  padding: 0.28rem 0.65rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  color: var(--panel-accent, #69f0ae);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    background 0.12s ease,
    transform 0.12s ease;
}

.account-username-chip em {
  font-style: normal;
  opacity: 0.7;
  font-weight: 650;
}

.account-username-chip strong {
  font-weight: 800;
}

.account-username-chip:hover {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 65%, transparent);
  transform: translateY(-1px);
}

.account-username-chip--on {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 75%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 22%, transparent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--panel-accent, #69f0ae) 22%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.account-form__foot {
  display: flex;
  justify-content: flex-end;
  padding-top: 0.25rem;
}

.account-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 2.45rem;
  padding: 0.5rem 1.05rem;
  border-radius: 999px;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    background 0.15s ease;
}

.account-btn:hover:not(:disabled) {
  transform: translateY(-1px);
}

.account-btn:disabled {
  opacity: 0.65;
  cursor: wait;
}

.account-btn--primary {
  background: var(--panel-accent, #69f0ae);
  color: var(--panel-accent-ink, #07140f);
}

.account-btn--ghost {
  background: transparent;
  border-color: var(--panel-border, rgb(255 255 255 / 0.14));
  color: var(--panel-muted, #cbd5e1);
}

.account-msg {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
}

.account-msg--ok {
  color: var(--panel-accent, #69f0ae);
}

.account-msg--err {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
}

.account-platforms__lead {
  margin: -0.35rem 0 0.45rem;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--panel-muted, #94a3b8);
}

.account-privacy-lead {
  margin: 1rem 0 0;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--panel-muted, #94a3b8);
}

.account-platforms__guide {
  margin: 0 0 1rem;
  font-size: 0.8rem;
  line-height: 1.45;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.account-platforms__guide a {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  font-weight: 750;
  text-decoration: none;
}

.account-platform {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding: 1rem;
  border-radius: 0.9rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
}

.account-platform__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.account-platform__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.7rem;
  background: color-mix(in srgb, rgb(27 40 56 / 0.9) var(--dk), rgb(255 255 255 / 0.9));
  color: color-mix(in oklab, #c7d5e0 var(--tn), #0f172a);
  border: 1px solid rgb(102 192 244 / 0.35);
}

.account-platform__meta {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}

.account-platform__meta strong {
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
}

.account-platform__badge {
  width: fit-content;
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.account-platform__badge--on {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.account-platform__facts {
  margin: 0;
  display: grid;
  gap: 0.55rem;
}

.account-platform__facts div {
  display: grid;
  gap: 0.15rem;
}

.account-platform__facts dt {
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.account-platform__facts dd {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 650;
  color: var(--panel-text, #e8eef7);
  word-break: break-all;
}

.account-steam-auto {
  display: flex;
  gap: 0.65rem;
  align-items: flex-start;
  margin-top: 0.85rem;
  padding: 0.7rem 0.8rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  cursor: pointer;
}

.account-steam-auto input {
  margin-top: 0.2rem;
  accent-color: #66c0f4;
}

.account-steam-auto strong {
  display: block;
  font-size: 0.86rem;
  font-weight: 750;
}

.account-steam-auto small {
  display: block;
  margin-top: 0.2rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.76rem;
  line-height: 1.4;
}

.account-platform__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.account-platform--yt {
  margin-top: 0.85rem;
}

.account-platform__icon--yt {
  background: rgba(255, 82, 82, 0.14) !important;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29) !important;
}

.account-yt-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.account-yt-av {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.15);
}

.account-yt-row strong {
  display: block;
  font-size: 0.95rem;
}

.account-yt-row small {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.8rem;
}

.account-btn--steam {
  background: color-mix(in srgb, #1b2838 var(--dk), #fff);
  border-color: rgb(102 192 244 / 0.45);
  color: color-mix(in oklab, #c7d5e0 var(--tn), #0f172a);
}

.account-btn--steam:hover:not(:disabled) {
  background: #2a475e;
  color: #fff;
}

.account-btn--youtube {
  background: #ff5252;
  border-color: rgb(var(--ink) / 0.2);
  color: #fff;
}

.account-btn--youtube:hover:not(:disabled) {
  background: #e53935;
}

.account-btn--yt-link {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
  background: rgba(255, 82, 82, 0.14);
  border: 1px solid rgba(255, 82, 82, 0.35);
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.account-platform--xbox {
  margin-top: 0.85rem;
}

.account-platform__icon--xbox {
  background: rgba(16, 124, 16, 0.16) !important;
  color: color-mix(in oklab, #9ae69a var(--ck), #137420) !important;
  border-color: rgba(16, 124, 16, 0.42) !important;
}

.account-btn--xbox {
  background: #107c10;
  border-color: rgb(var(--ink) / 0.18);
  color: #fff;
}

.account-btn--xbox:hover:not(:disabled) {
  background: #0d6a0d;
}

.account-btn--xbox-link {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
  background: rgba(16, 124, 16, 0.14);
  border: 1px solid rgba(16, 124, 16, 0.4);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.account-platform--psn {
  margin-top: 0.85rem;
}

.account-platform--epic {
  margin-top: 0.85rem;
}

.account-platform__icon--epic {
  background: rgba(167, 139, 250, 0.16) !important;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c) !important;
  border-color: rgba(167, 139, 250, 0.42) !important;
}

.account-btn--epic {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  text-decoration: none;
  background: #6d28d9;
  border: 1px solid rgb(var(--ink) / 0.18);
  color: #fff;
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.account-btn--epic:hover {
  background: #5b21b6;
}

.account-btn--epic-link {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
  background: rgba(167, 139, 250, 0.14);
  border: 1px solid rgba(167, 139, 250, 0.4);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.account-platform--nintendo {
  margin-top: 0.85rem;
}

.account-platform__icon--nintendo {
  background: rgba(230, 0, 18, 0.16) !important;
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941) !important;
  border-color: rgba(230, 0, 18, 0.42) !important;
}

.account-btn--nintendo {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  text-decoration: none;
  background: #e60012;
  border: 1px solid rgb(var(--ink) / 0.18);
  color: #fff;
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.account-btn--nintendo:hover {
  background: #c40010;
}

.account-btn--nintendo-link {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
  background: rgba(230, 0, 18, 0.14);
  border: 1px solid rgba(230, 0, 18, 0.4);
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941);
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.account-platform__icon--psn {
  background: rgba(0, 112, 209, 0.16) !important;
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b) !important;
  border-color: rgba(0, 112, 209, 0.4) !important;
}

.account-psn-steps {
  margin: 0 0 0.75rem;
  padding-left: 1.15rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.8rem;
  line-height: 1.5;
}

.account-psn-steps a {
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  font-weight: 750;
  word-break: break-all;
}

.account-psn-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.account-psn-wizard {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.account-psn-wizard__step {
  margin: 0;
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.account-psn-form textarea {
  width: 100%;
  min-height: 4.5rem;
  resize: vertical;
  padding: 0.65rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.14));
  background: var(--panel-soft, rgb(0 0 0 / 0.28));
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
  line-height: 1.4;
}

.account-btn--psn {
  background: #0070d1;
  border-color: rgb(var(--ink) / 0.2);
  color: #fff;
}

.account-btn--psn:hover:not(:disabled) {
  background: #005bab;
}

.account-btn--psn-link {
  display: inline-flex;
  align-items: center;
  text-decoration: none;
  background: rgba(0, 112, 209, 0.14);
  border: 1px solid rgba(0, 112, 209, 0.4);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  padding: 0.5rem 0.9rem;
  border-radius: 0.65rem;
  font-weight: 700;
  font-size: 0.85rem;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* —— Aydınlık mod: pastel / açık mürekkep kontrastı —— */
.panel-shell[data-theme="light"] .account-username-chip,
html:not(.dark) .account-username-chip {
  color: #1e40af;
  border-color: rgba(37, 99, 235, 0.4);
  background: rgba(37, 99, 235, 0.12);
}

.panel-shell[data-theme="light"] .account-username-chip--on,
html:not(.dark) .account-username-chip--on {
  color: #1e3a8a;
  border-color: rgba(37, 99, 235, 0.55);
  background: rgba(37, 99, 235, 0.18);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.16);
}

.panel-shell[data-theme="light"] .account-platform__badge--on,
html:not(.dark) .account-platform__badge--on {
  color: #2563eb;
  font-weight: 800;
}

.panel-shell[data-theme="light"] .account-platform__facts dt,
html:not(.dark) .account-platform__facts dt {
  color: #475569;
}

.panel-shell[data-theme="light"] .account-platforms__guide,
.panel-shell[data-theme="light"] .account-platforms__lead,
.panel-shell[data-theme="light"] .account-psn-steps,
.panel-shell[data-theme="light"] .account-yt-row small,
.panel-shell[data-theme="light"] .account-hint,
html:not(.dark) .account-platforms__guide,
html:not(.dark) .account-platforms__lead,
html:not(.dark) .account-psn-steps,
html:not(.dark) .account-yt-row small,
html:not(.dark) .account-hint {
  color: #334155;
}

.panel-shell[data-theme="light"] .account-platforms__guide a,
.panel-shell[data-theme="light"] .account-psn-steps a,
html:not(.dark) .account-platforms__guide a,
html:not(.dark) .account-psn-steps a {
  color: #0369a1;
}

.panel-shell[data-theme="light"] .account-btn--yt-link,
html:not(.dark) .account-btn--yt-link {
  background: rgba(220, 38, 38, 0.12);
  border-color: rgba(185, 28, 28, 0.45);
  color: #b91c1c;
}

.panel-shell[data-theme="light"] .account-btn--xbox-link,
html:not(.dark) .account-btn--xbox-link {
  background: rgba(16, 124, 16, 0.14);
  border-color: rgba(13, 106, 13, 0.5);
  color: #0d6a0d;
}

.panel-shell[data-theme="light"] .account-btn--epic-link,
html:not(.dark) .account-btn--epic-link {
  background: rgba(109, 40, 217, 0.12);
  border-color: rgba(91, 33, 182, 0.45);
  color: #5b21b6;
}

.panel-shell[data-theme="light"] .account-btn--nintendo-link,
html:not(.dark) .account-btn--nintendo-link {
  background: rgba(230, 0, 18, 0.12);
  border-color: rgba(196, 0, 16, 0.45);
  color: #b91c1c;
}

.panel-shell[data-theme="light"] .account-btn--psn-link,
html:not(.dark) .account-btn--psn-link {
  background: rgba(0, 112, 209, 0.12);
  border-color: rgba(0, 91, 171, 0.45);
  color: #005bab;
}

.panel-shell[data-theme="light"] .account-platform__icon--yt,
html:not(.dark) .account-platform__icon--yt {
  background: rgba(220, 38, 38, 0.14) !important;
  color: #b91c1c !important;
}

.panel-shell[data-theme="light"] .account-platform__icon--xbox,
html:not(.dark) .account-platform__icon--xbox {
  background: rgba(16, 124, 16, 0.16) !important;
  color: #0d6a0d !important;
  border-color: rgba(13, 106, 13, 0.45) !important;
}

.panel-shell[data-theme="light"] .account-platform__icon--epic,
html:not(.dark) .account-platform__icon--epic {
  background: rgba(109, 40, 217, 0.14) !important;
  color: #5b21b6 !important;
  border-color: rgba(91, 33, 182, 0.42) !important;
}

.panel-shell[data-theme="light"] .account-platform__icon--nintendo,
html:not(.dark) .account-platform__icon--nintendo {
  background: rgba(230, 0, 18, 0.12) !important;
  color: #b91c1c !important;
  border-color: rgba(196, 0, 16, 0.42) !important;
}

.panel-shell[data-theme="light"] .account-platform__icon--psn,
html:not(.dark) .account-platform__icon--psn {
  background: rgba(0, 112, 209, 0.14) !important;
  color: #005bab !important;
  border-color: rgba(0, 91, 171, 0.42) !important;
}

.panel-shell[data-theme="light"] .account-steam-auto,
html:not(.dark) .account-steam-auto {
  border-color: rgba(15, 23, 42, 0.12);
  background: rgba(15, 23, 42, 0.04);
}

</style>
