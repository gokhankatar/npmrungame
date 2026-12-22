<script setup lang="ts">
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import GuideContactCta from "~/components/layout/GuideContactCta.vue";
definePageMeta({
  layout: false,
});

useSeoMeta({
  title: tt("Rehberler | npmrungame"),
  description:
    tt("npmrungame paneli rehberleri: Steam gizlilik ayarları, istek listesi ve başarımların görünmesi."),
});

const guides = [
  {
    to: "/rehber/steam-gizlilik",
    icon: "mdi-steam",
    title: tt("Steam gizlilik ayarları"),
    text: tt("İstek listesi, başarımlar ve oyun detaylarını panelde görmek için Public nasıl yapılır."),
  },
  {
    to: "/rehber/siralama-algoritmasi",
    icon: "mdi-trophy-outline",
    title: tt("Sıralama algoritması"),
    text: tt("Keşfet’teki En İyi Oyuncular puanı nasıl hesaplanır: platin, başarım ve platform çarpanı."),
  },
] as const;
</script>

<template>
  <div class="guides">
    <div class="guides__bg" aria-hidden="true">
      <CommonDailyBackdrop class="guides__bg-img" />
      <div class="guides__veil" />
    </div>

    <header class="guides__nav">
      <NuxtLink to="/" class="guides__brand">
        <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="guides__nav-links pnm-desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <SubtitleNavLink chip />
        <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink to="/basla" class="guides__cta">{{ tt("Başla") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="guides__main">
      <p class="guides__eyebrow">{{ tt("Yardım") }}</p>
      <h1>{{ tt("Rehberler") }}</h1>
      <p class="guides__lead">
        {{ tt("Panelde bir şey görünmüyorsa önce buraya bak — çoğu zaman Steam / platform gizlilik ayarıdır.") }}
      </p>

      <div class="guides__grid">
        <NuxtLink
          v-for="g in guides"
          :key="g.to"
          :to="g.to"
          class="guides__card"
        >
          <v-icon :icon="g.icon" size="28" />
          <div>
            <strong>{{ g.title }}</strong>
            <span>{{ g.text }}</span>
          </div>
          <v-icon icon="mdi-arrow-right" size="18" class="guides__arrow" />
        </NuxtLink>
      </div>

      <GuideContactCta />
    </main>
  </div>
</template>

<style scoped>
.guides {
  position: relative;
  min-height: 100vh;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.guides__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.guides__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(0.85) brightness(0.45);
}

.guides__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(245 247 250 / 0.65)), color-mix(in srgb, rgba(8, 12, 22, 0.92) var(--dk), rgb(245 247 250 / 1)));
}

.guides__nav,
.guides__main {
  position: relative;
  z-index: 1;
  max-width: max(820px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.1rem 1.25rem;
}

.guides__nav {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
}

.guides__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: inherit;
  text-decoration: none;
  font-weight: 850;
}

.guides__brand img {
  border-radius: 0.55rem;
}

.guides__nav-links {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.guides__nav-links a {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.78) var(--tn), rgb(11 18 32 / 0.98));
  text-decoration: none;
  font-size: 0.9rem;
  font-weight: 650;
}

.guides__nav-links a:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.guides__cta {
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.16);
  color: color-mix(in oklab, #d7eefc var(--tn), #0f172a);
  text-decoration: none;
  font-weight: 800;
  font-size: 0.88rem;
}

.guides__eyebrow {
  margin: 1rem 0 0;
  font-size: 0.75rem;
  font-weight: 850;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.guides__main h1 {
  margin: 0.35rem 0 0;
  font-size: clamp(1.8rem, 4vw, 2.4rem);
  font-weight: 900;
}

.guides__lead {
  margin: 0.7rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  max-width: 36rem;
  line-height: 1.55;
}

.guides__grid {
  display: grid;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.guides__card {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 0.85rem;
  align-items: center;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.04);
  color: inherit;
  text-decoration: none;
}

.guides__card strong {
  display: block;
  font-size: 1.02rem;
  font-weight: 850;
}

.guides__card span {
  display: block;
  margin-top: 0.25rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.88rem;
  line-height: 1.45;
}

.guides__arrow {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}
</style>
