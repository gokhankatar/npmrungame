<script setup lang="ts">
import { useAuthReady } from "~/composables/auth/useAuthReady";
import store from "~/store/store";

/** Masaüstü uygulamasının girişi: oturum bu tarayıcıdan uygulamaya aktarılır (server/utils/modules/auth/desktopLogin.ts) */
definePageMeta({ layout: "auth", ssr: false });
useSeoMeta({ title: () => tt("Uygulamada giriş yap") + " | npmrungame", robots: "noindex, nofollow", referrer: "no-referrer" });

const route = useRoute();
const { $auth } = useNuxtApp() as any;
const { waitForAuth } = useAuthReady();
const _store = store();
const challenge = computed(() => String(route.query.c || ""));
const valid = computed(() => /^[A-Za-z0-9_-]{43}$/.test(challenge.value));
const ready = ref(false);
const busy = ref(false);
const link = ref("");
const error = ref("");
const who = computed(() => String(_store.user?.displayName || _store.user?.username || $auth?.currentUser?.email || ""));

onMounted(async () => {
  if (!(await waitForAuth())) {
    await navigateTo({ path: "/auth/login", query: { next: route.fullPath } });
    return;
  }
  ready.value = true;
});

async function approve() {
  busy.value = true;
  error.value = "";
  try {
    const t = await $auth.currentUser.getIdToken();
    const { code } = await $fetch<{ code: string }>("/api/auth/desktop/start", {
      method: "POST",
      body: { challenge: challenge.value },
      headers: { Authorization: `Bearer ${t}` },
    });
    link.value = `npmrungame://login?code=${code}`;
    window.location.href = link.value;
  } catch {
    error.value = tt("Bağlanamadı. Biraz sonra yeniden dene.");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="auth-form">
    <div class="auth-form__brand">
      <img src="/media/brand/oyuntakip-logo.png" alt="npmrungame" width="72" height="72" />
    </div>
    <p v-if="!valid" class="app-login__text">{{ tt("Bu bağlantı eksik. Uygulamadan yeniden başlat.") }}</p>
    <template v-else-if="link">
      <h1 class="app-login__title">{{ tt("Uygulamaya dönebilirsin") }}</h1>
      <p class="app-login__text">{{ tt("Tarayıcı izin isterse «Aç»a bas. Bu sekmeyi kapatabilirsin.") }}</p>
      <a :href="link" class="app-login__btn">{{ tt("Uygulamayı aç") }}</a>
    </template>
    <template v-else>
      <h1 class="app-login__title">{{ tt("Uygulamada giriş yap") }}</h1>
      <p class="app-login__text">
        {{ tt("Masaüstü uygulaması bu hesapla giriş yapacak:") }} <strong>{{ who }}</strong>
      </p>
      <p class="app-login__text app-login__text--small">{{ tt("Bu isteği az önce uygulamadan sen başlatmadıysan sayfayı kapat.") }}</p>
      <button type="button" class="app-login__btn" :disabled="!ready || busy" @click="approve">
        {{ tt("Evet, giriş yap") }}
      </button>
      <p v-if="error" class="app-login__text" role="alert">{{ error }}</p>
    </template>
  </div>
</template>

<style scoped>
.app-login__title {
  margin: 0 0 0.6rem;
  font-size: 1.35rem;
  font-weight: 850;
  text-align: center;
}

.app-login__text {
  margin: 0 0 0.8rem;
  line-height: 1.5;
  text-align: center;
}

.app-login__text--small {
  font-size: 0.82rem;
  opacity: 0.75;
}

.app-login__btn {
  display: block;
  width: 100%;
  padding: 0.85rem 1rem;
  border-radius: 0.8rem;
  background: #69f0ae;
  color: #07140f;
  font-weight: 800;
  text-align: center;
  text-decoration: none;
}

.app-login__btn:disabled {
  opacity: 0.6;
}
</style>
