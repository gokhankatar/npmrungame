<template>
  <div class="yt-cb">
    <div class="yt-cb__card">
      <template v-if="isProcessing">
        <v-progress-circular indeterminate color="#ff5252" size="48" width="3" />
        <p class="yt-cb__text">{{ tt("YouTube bağlanıyor…") }}</p>
      </template>

      <template v-else-if="error">
        <v-icon icon="mdi-alert-circle" size="48" color="error" />
        <p class="yt-cb__text">{{ error }}</p>
        <div class="yt-cb__actions">
          <NuxtLink
            to="/dashboard/account?tab=platforms"
            class="yt-cb__btn yt-cb__btn--primary"
          >
            {{ tt("Hesaba dön") }}
          </NuxtLink>
        </div>
      </template>

      <template v-else>
        <v-icon icon="mdi-check-circle" size="48" color="#69f0ae" />
        <p class="yt-cb__text">{{ tt("YouTube kanalın bağlandı") }}</p>
        <p class="yt-cb__sub">{{ tt("Hesap sayfasına yönlendiriliyorsun…") }}</p>
      </template>
    </div>
  </div>
</template>

<script lang="ts" setup>
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "~/data/docs";
import store from "~/store/store";
import { savePrivateProfile } from "~/utils/auth/privateProfile";

definePageMeta({
  layout: "auth",
  ssr: false,
});

const route = useRoute();
const router = useRouter();
const { $db, $auth } = useNuxtApp();
const _store = store();

const isProcessing = ref(true);
const error = ref("");

function waitForAuthUser(timeoutMs = 8000) {
  return new Promise<import("~/data/session").AuthUser | null>((resolve) => {
    if ($auth?.currentUser) {
      resolve($auth.currentUser);
      return;
    }
    if (!$auth) {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => {
      unsub();
      resolve($auth.currentUser);
    }, timeoutMs);
    const unsub = $auth.onAuthStateChanged((user) => {
      clearTimeout(timer);
      unsub();
      resolve(user);
    });
  });
}

onMounted(async () => {
  try {
    const errQ = String(route.query.error || "").trim();
    if (errQ) {
      error.value = errQ;
      isProcessing.value = false;
      return;
    }

    const ticket = String(route.query.ticket || "").trim();
    if (!ticket) {
      error.value = tt("Geçersiz YouTube yanıtı.");
      isProcessing.value = false;
      return;
    }

    const authUser = await waitForAuthUser();
    if (!authUser) {
      error.value = tt("YouTube bağlamak için önce panele giriş yap.");
      isProcessing.value = false;
      return;
    }

    const res = await $fetch<{
      success?: boolean;
      data?: {
        uid: string;
        channelId: string;
        title: string;
        customUrl: string | null;
        thumb: string | null;
        subscriberCount: string | null;
        viewCount: string | null;
        videoCount: string | null;
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      };
    }>("/api/youtube/oauth/ticket", { query: { ticket }, headers: { Authorization: `Bearer ${await authUser.getIdToken()}` } });

    const data = res.data;
    if (!data?.channelId) {
      error.value = tt("Kanal bilgisi alınamadı.");
      isProcessing.value = false;
      return;
    }

    if (data.uid !== authUser.uid) {
      error.value = tt("Oturum ile OAuth eşleşmedi. Tekrar dene.");
      isProcessing.value = false;
      return;
    }

    if (!$db) throw new Error("Firestore yok");

    // ÖNEMLİ: Google tekrar bağlanmada (zaten izinli uygulama) bazen refresh_token DÖNDÜRMEZ.
    // O durumda null yazıp mevcut refresh token'ı SİLMEMELİYİZ — yoksa access token süresi dolunca
    // yenileyecek token kalmaz ve kullanıcı "tekrar izin ver" döngüsüne düşer.
    const tokens: Record<string, unknown> = {
      youtubeAccessToken: data.accessToken,
      youtubeTokenExpiresAt: data.expiresAt,
    };
    if (data.refreshToken) tokens.youtubeRefreshToken = data.refreshToken;
    const payload = {
      youtubeChannelId: data.channelId,
      youtubeTitle: data.title,
      youtubeCustomUrl: data.customUrl,
      youtubeThumb: data.thumb,
      youtubeSubscriberCount: data.subscriberCount,
      youtubeViewCount: data.viewCount,
      youtubeVideoCount: data.videoCount,
      youtubeLinkedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const userDocRef = doc($db, "registered_users", authUser.uid);
    const snap = await getDoc(userDocRef);
    if (snap.exists()) {
      await updateDoc(userDocRef, payload);
      const priv = await savePrivateProfile(authUser, tokens);
      _store.setUser({ ..._store.user, ...snap.data(), ...payload, ...priv, uid: authUser.uid });
    } else {
      const userData = {
        uid: authUser.uid,
        username:
          authUser.displayName ||
          authUser.email?.split("@")[0] ||
          "Oyuncu",
        createdAt: serverTimestamp(),
        ...payload,
      };
      await setDoc(userDocRef, userData);
      const priv = await savePrivateProfile(authUser, tokens);
      _store.setUser({ ..._store.user, ...userData, ...priv });
    }

    isProcessing.value = false;
    setTimeout(() => {
      router.replace("/dashboard/platforms/youtube");
    }, 1100);
  } catch (err: any) {
    console.error("YouTube callback:", err);
    error.value =
      err?.data?.message || err?.message || tt("YouTube bağlanırken hata oluştu.");
    isProcessing.value = false;
  }
});
</script>

<style scoped>
.yt-cb {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: min(70vh, 28rem);
  padding: 1rem;
}

.yt-cb__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.85rem;
  width: 100%;
  max-width: 26rem;
  padding: 2rem 1.5rem;
  border-radius: 1.15rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgb(12 18 32 / 0.92) var(--dk), rgb(255 255 255 / 0.92));
  text-align: center;
}

.yt-cb__text {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.yt-cb__sub {
  margin: 0;
  font-size: 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.yt-cb__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: center;
  margin-top: 0.35rem;
}

.yt-cb__btn {
  display: inline-flex;
  align-items: center;
  min-height: 2.35rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.14);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}

.yt-cb__btn--primary {
  border-color: transparent;
  background: #ff5252;
  color: #fff;
}
</style>
