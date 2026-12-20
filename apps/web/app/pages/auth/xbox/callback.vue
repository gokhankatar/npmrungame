<template>
  <div class="xb-cb">
    <div class="xb-cb__card">
      <template v-if="isProcessing">
        <v-progress-circular indeterminate color="#107c10" size="48" width="3" />
        <p class="xb-cb__text">{{ tt("Xbox bağlanıyor…") }}</p>
      </template>

      <template v-else-if="error">
        <v-icon icon="mdi-alert-circle" size="48" color="error" />
        <p class="xb-cb__text">{{ error }}</p>
        <div class="xb-cb__actions">
          <NuxtLink
            to="/dashboard/account?tab=platforms"
            class="xb-cb__btn xb-cb__btn--primary"
          >
            {{ tt("Hesaba dön") }}
          </NuxtLink>
        </div>
      </template>

      <template v-else>
        <v-icon icon="mdi-check-circle" size="48" color="#69f0ae" />
        <p class="xb-cb__text">{{ tt("Xbox hesabın bağlandı") }}</p>
        <p class="xb-cb__sub">{{ tt("Xbox hub’a yönlendiriliyorsun…") }}</p>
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
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import store from "~/store/store";
import { savePrivateProfile } from "~/utils/auth/privateProfile";

definePageMeta({
  layout: "auth",
  ssr: false,
});

const route = useRoute();
const router = useRouter();
const { $firestore, $auth } = useNuxtApp();
const _store = store();

const isProcessing = ref(true);
const error = ref("");

function waitForAuthUser(timeoutMs = 8000) {
  return new Promise<import("firebase/auth").User | null>((resolve) => {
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
    const unsub = onAuthStateChanged($auth, (user) => {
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
      error.value = tt("Geçersiz Xbox yanıtı.");
      isProcessing.value = false;
      return;
    }

    const authUser = await waitForAuthUser();
    if (!authUser) {
      error.value = tt("Xbox bağlamak için önce panele giriş yap.");
      isProcessing.value = false;
      return;
    }

    const res = await $fetch<{
      success?: boolean;
      data?: {
        uid: string;
        xuid: string;
        gamertag: string;
        gamerpic: string | null;
        gamerscore: number | null;
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      };
    }>("/api/xbox/oauth/ticket", { query: { ticket } });

    const data = res.data;
    if (!data?.xuid) {
      error.value = tt("Xbox profili alınamadı.");
      isProcessing.value = false;
      return;
    }

    if (data.uid !== authUser.uid) {
      error.value = tt("Oturum ile OAuth eşleşmedi. Tekrar dene.");
      isProcessing.value = false;
      return;
    }

    if (!$firestore) throw new Error("Firestore yok");

    const tokens = {
      xboxAccessToken: data.accessToken,
      xboxRefreshToken: data.refreshToken,
      xboxTokenExpiresAt: data.expiresAt,
    };
    const payload = {
      xboxXuid: data.xuid,
      xboxGamertag: data.gamertag,
      xboxGamerpic: data.gamerpic,
      xboxGamerscore: data.gamerscore,
      xboxLinkedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const userDocRef = doc($firestore, "registered_users", authUser.uid);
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
      router.replace("/dashboard/platforms/xbox");
    }, 1100);
  } catch (err: any) {
    console.error("Xbox callback:", err);
    error.value =
      err?.data?.message || err?.message || tt("Xbox bağlanırken hata oluştu.");
    isProcessing.value = false;
  }
});
</script>

<style scoped>
.xb-cb {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: min(70vh, 28rem);
  padding: 1rem;
}

.xb-cb__card {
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

.xb-cb__text {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.xb-cb__sub {
  margin: 0;
  font-size: 0.85rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.xb-cb__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: center;
  margin-top: 0.35rem;
}

.xb-cb__btn {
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

.xb-cb__btn--primary {
  border-color: transparent;
  background: #107c10;
  color: #fff;
}
</style>
