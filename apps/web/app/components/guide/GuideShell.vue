<script setup lang="ts">
/** Oyun rehberi sayfalarının iskeleti: arka plan, üst menü, ortalanmış içerik */
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
</script>

<template>
  <div class="gs">
    <div class="gs__bg" aria-hidden="true">
      <CommonDailyBackdrop class="gs__bg-img" />
      <div class="gs__veil" />
    </div>
    <header class="gs__nav">
      <NuxtLink to="/" class="gs__brand">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="gs__links pnm-desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <NuxtLink to="/oyun-rehberi">{{ tt("Uçtan uca rehberler") }}</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink to="/basla" class="gs__cta">{{ tt("Başla") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>
    <main class="gs__main">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.gs { position: relative; min-height: 100vh; color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a); font-family: Montserrat, ui-sans-serif, system-ui, sans-serif; }
.gs__bg { position: fixed; inset: 0; z-index: 0; pointer-events: none; }
.gs__bg-img { width: 100%; height: 100%; object-fit: cover; filter: saturate(0.85) brightness(0.45); }
.gs__veil { position: absolute; inset: 0; background: linear-gradient(180deg, color-mix(in srgb, rgba(8, 12, 22, 0.6) var(--dk), rgb(245 247 250 / 0.7)), color-mix(in srgb, rgba(8, 12, 22, 0.94) var(--dk), rgb(245 247 250 / 1))); }
.gs__nav, .gs__main { position: relative; z-index: 1; max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px)); margin: 0 auto; padding: 1.1rem 1.25rem; }
.gs__main { padding-bottom: 4rem; }
.gs__nav { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
.gs__brand { display: inline-flex; align-items: center; gap: 0.55rem; color: inherit; text-decoration: none; font-weight: 850; }
.gs__brand img { border-radius: 0.55rem; }
.gs__links { display: flex; align-items: center; gap: 0.85rem; flex-wrap: wrap; }
.gs__links a { color: color-mix(in oklab, rgba(232, 238, 247, 0.78) var(--tn), rgb(11 18 32 / 0.98)); text-decoration: none; font-size: 0.9rem; font-weight: 650; }
.gs__links a:hover { color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.gs__cta { padding: 0.4rem 0.85rem; border-radius: 999px; background: rgba(102, 192, 244, 0.16); font-weight: 800 !important; }
</style>
