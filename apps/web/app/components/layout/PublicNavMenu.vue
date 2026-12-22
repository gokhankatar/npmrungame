<script setup lang="ts">
/**
 * Herkese açık sayfaların mobil menüsü: hamburger + tam ekran panel.
 * Sayfanın kendi yatay menüsüne `pnm-desktop` sınıfı verilir; ≤720px'te gizlenir.
 */
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import store from "~/store/store";

const _store = store();
const route = useRoute();
const open = ref(false);
const mounted = ref(false);
const signedIn = computed(() => mounted.value && !!_store.user?.uid);

const LINKS = [
  { to: "/", label: tt("Anasayfa") },
  { to: "/kesfet", label: tt("Keşfet") },
  { to: "/en-cok-oynananlar", label: tt("En çok oynananlar") },
  { to: "/rehber", label: tt("Rehberler") },
  { to: "/indir", label: tt("Windows uygulaması") },
  { to: "/iletisim", label: tt("İletişim") },
] as const;

function close() {
  open.value = false;
}
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") close();
}

watch(open, (v) => {
  if (import.meta.client) document.documentElement.style.overflow = v ? "hidden" : "";
});
watch(() => route.path, close);

onMounted(() => {
  mounted.value = true;
  window.addEventListener("keydown", onKey);
});
onUnmounted(() => {
  window.removeEventListener("keydown", onKey);
  document.documentElement.style.overflow = "";
});
</script>

<template>
  <div class="pnm">
    <button
      type="button"
      class="pnm__btn"
      :aria-expanded="open"
      :aria-label="tt('Menüyü aç')"
      @click="open = true"
    >
      <v-icon icon="mdi-menu" size="22" />
    </button>

    <Teleport v-if="open" to="body">
      <div class="pnm__sheet" role="dialog" aria-modal="true" :aria-label="tt('Menü')">
        <div class="pnm__head">
          <NuxtLink to="/" class="pnm__brand" @click="close">
            <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
            <span>npmrungame</span>
          </NuxtLink>
          <button type="button" class="pnm__btn" :aria-label="tt('Menüyü kapat')" @click="close">
            <v-icon icon="mdi-close" size="22" />
          </button>
        </div>
        <nav class="pnm__links" :aria-label="tt('Mobil menü')">
          <NuxtLink
            v-for="l in LINKS"
            :key="l.to"
            :to="l.to"
            :class="{ 'pnm__on': route.path === l.to }"
            @click="close"
          >
            {{ l.label }}
          </NuxtLink>
          <GiftNavLink @click="close" />
          <SubtitleNavLink :class="{ 'pnm__on': route.path === '/turkce-altyazi' }" @click="close" />
          <NuxtLink v-if="signedIn" to="/dashboard" class="pnm__cta" @click="close">
            <v-icon icon="mdi-view-dashboard-outline" size="18" />
            {{ tt("Panele dön") }}
          </NuxtLink>
          <NuxtLink v-else to="/basla" class="pnm__cta" @click="close">
            <v-icon icon="mdi-rocket-launch" size="18" />
            {{ tt("Başla") }}
          </NuxtLink>
        </nav>
        <div class="pnm__prefs">
          <CommonAppPreferences variant="inline" />
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style>
@media (max-width: 720px) {
  .pnm-desktop {
    display: none !important;
  }
}
</style>

<style scoped>
.pnm {
  display: none;
}
.pnm__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
}
.pnm__sheet {
  display: none;
}
@media (max-width: 720px) {
  .pnm {
    display: block;
  }
  .pnm__sheet {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 1.15rem 1.25rem 1.5rem;
    background: color-mix(in srgb, #070b14 var(--dk), #fff);
    color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
    font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
  }
}
.pnm__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}
.pnm__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: inherit;
  text-decoration: none;
  font-weight: 800;
}
.pnm__brand img {
  border-radius: 50%;
}
.pnm__links {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  flex: 1;
}
.pnm__links a {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.9rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  text-decoration: none;
  font-size: 1.08rem;
  font-weight: 750;
  letter-spacing: -0.02em;
}
.pnm__links a.pnm__on {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
.pnm__links a.pnm__cta {
  justify-content: center;
  margin-top: 0.6rem;
  min-height: 3rem;
  color: color-mix(in srgb, #04150e var(--gk), #fff);
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%, color-mix(in srgb, #34d399 var(--gk), var(--gb)) 45%, color-mix(in srgb, #10b981 var(--gk), var(--gb)) 100%);
  border-color: rgb(var(--ink) / 0.22);
  box-shadow: 0 8px 20px color-mix(in srgb, rgba(16, 185, 129, 0.28) var(--gk), rgb(37 99 235 / 0.28));
}
.pnm__prefs {
  margin-top: 1.25rem;
  padding-bottom: env(safe-area-inset-bottom, 0);
}
</style>
