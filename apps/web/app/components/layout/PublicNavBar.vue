<script setup lang="ts">
/**
 * Herkese açık sayfaların ortak üst menüsü (sağ taraf): geniş ekranda bağlantılar, dar ekranda hamburger.
 * Yeni bağlantı buraya ve gerekiyorsa PublicNavMenu'ye eklenir; sayfalar kendi menüsünü yazmaz.
 */
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import store from "~/store/store";

const _store = store();
/** Sunucu çizimiyle uyuşsun diye sayfa açıldıktan sonra */
const mounted = ref(false);
onMounted(() => (mounted.value = true));
const signedIn = computed(() => mounted.value && !!_store.user?.uid);
</script>

<template>
  <div class="sitenav">
    <nav class="sitenav__links pnm-desktop" :aria-label="tt('Ana menü')">
      <GiftNavLink chip />
      <SubtitleNavLink chip />
      <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
      <NuxtLink to="/forum">{{ tt("Forum") }}</NuxtLink>
      <NuxtLink to="/oyun-rehberi">{{ tt("Oyun rehberleri") }}</NuxtLink>
      <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
      <NuxtLink v-if="signedIn" to="/dashboard" class="sitenav__cta"><v-icon icon="mdi-view-dashboard-outline" size="16" />{{ tt("Panele dön") }}</NuxtLink>
      <NuxtLink v-else to="/basla" class="sitenav__cta"><v-icon icon="mdi-rocket-launch" size="16" />{{ tt("Başla") }}</NuxtLink>
    </nav>
    <slot />
    <PublicNavMenu />
  </div>
</template>

<style scoped>
.sitenav, .sitenav__links { display: flex; align-items: center; }
.sitenav { flex: none; gap: 0.6rem; }
.sitenav__links { gap: 1rem; }
.sitenav__links a { color: var(--sitenav-ink, color-mix(in oklab, rgb(232 238 247 / 0.84) var(--tn), #1e293b)); font-size: 0.88rem; font-weight: 700; text-decoration: none; text-shadow: var(--sitenav-shadow, none); white-space: nowrap; }
.sitenav__links a:hover, .sitenav__links a.router-link-active { color: var(--sitenav-ink-on, color-mix(in oklab, #6ee7b7 var(--gk), var(--gt))); }
.sitenav__links a.sitenav__cta { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.35rem; padding: 0 1rem; border-radius: 99px; background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb))); color: color-mix(in srgb, #04150e var(--gk), #fff); font-weight: 800; text-shadow: none; transition: filter 0.15s, transform 0.15s; }
.sitenav__links a.sitenav__cta:hover { filter: brightness(1.07); transform: translateY(-1px); }
.sitenav__links a:focus-visible { outline: 2px solid #34d399; outline-offset: 3px; border-radius: 0.4rem; }
</style>
