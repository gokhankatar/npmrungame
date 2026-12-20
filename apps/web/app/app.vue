<script lang="ts" setup>
import { useDesktopBridge } from "~/composables/desktop/useDesktopBridge";
import PwaShellBars from "~/components/pwa/PwaShellBars.vue";
import CookieConsent from "~/components/common/CookieConsent.vue";
import Scroll_To_Top from "~/components/common/Scroll_To_Top.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAppTheme } from "~/composables/ui/useAppTheme";

const { theme } = useAppTheme();
const { locale } = useAppLocale();
// Site geneli JSON-LD (<head>) — bileşen değil: boş şablon hydration kaydırıyordu
useSiteJsonLd();
// PSN / Xbox'ta oynanan oyunu Keşfet "canlı" için Firestore'a yazar (giriş + bağlı hesap varsa)
useLivePresenceReporter();
// Windows uygulamasında bildirimler (tarayıcıda iş yapmaz)
useDesktopBridge();
const route = useRoute();
const nuxtError = useError();

/** Admin + auth + dashboard + marketing bare pages: full-bleed */
const isBareLayout = computed(
  () =>
    !!nuxtError.value ||
    route.meta.layout === "admin" ||
    route.meta.layout === "auth" ||
    route.meta.layout === "panel" ||
    route.meta.layout === "bare" ||
    route.meta.layout === false ||
    route.path.startsWith("/admin") ||
    route.path.startsWith("/auth") ||
    route.path.startsWith("/dashboard") ||
    route.path.startsWith("/top-10") ||
    route.path.startsWith("/top-9") ||
    route.path.startsWith("/en-cok-oynananlar") ||
    route.path.startsWith("/hakkimizda") ||
    route.path.startsWith("/iletisim") ||
    route.path.startsWith("/gizlilik") ||
    route.path.startsWith("/kullanim-kosullari") ||
    route.path.startsWith("/cerez-politikasi") ||
    route.path.startsWith("/rehber") ||
    route.path === "/indir" ||
    route.path === "/turkce-altyazi" ||
    route.path.startsWith("/basla") ||
    route.path.startsWith("/game-detail") ||
    route.path.startsWith("/oyuncu") ||
    route.path.startsWith("/kesfet") ||
    route.path === "/offline" ||
    route.path === "/"
);

useSiteSeo();
</script>

<template>
  <v-app :theme="theme || 'dark'">
    <NuxtPwaManifest />
    <!-- Dil değişince sayfa yeniden kurulur: setup içinde bir kez hesaplanan metinler de değişsin -->
    <NuxtLayout v-if="isBareLayout" :key="locale">
      <NuxtPage />
    </NuxtLayout>
    <v-main v-else class="root-main">
      <v-container fluid class="root-container pa-0">
        <NuxtLayout :key="locale">
          <NuxtPage />
        </NuxtLayout>
      </v-container>
    </v-main>
    <PwaShellBars />
    <CookieConsent />
    <Scroll_To_Top />
  </v-app>
</template>

<style scoped>
.root-main {
  padding: 0;
  overflow-x: hidden;
}

.root-container {
  max-width: 100%;
  margin: 0;
}
</style>
