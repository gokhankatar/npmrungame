<script setup lang="ts">
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";

defineProps<{
  eyebrow: string;
  title: string;
  lead: string;
  updated: string;
}>();
</script>

<template>
  <div class="legal">
    <div class="legal__bg" aria-hidden="true">
      <CommonDailyBackdrop class="legal__bg-img" />
      <div class="legal__veil" />
    </div>

    <header class="legal__nav">
      <NuxtLink to="/" class="legal__brand" :aria-label="tt('npmrungame anasayfa')">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="36"
          height="36"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="legal__nav-links pnm-desktop" :aria-label="tt('Yasal menü')">
        <NuxtLink to="/gizlilik">{{ tt("Gizlilik") }}</NuxtLink>
        <NuxtLink to="/kullanim-kosullari">{{ tt("Koşullar") }}</NuxtLink>
        <NuxtLink to="/cerez-politikasi">{{ tt("Çerezler") }}</NuxtLink>
        <NuxtLink to="/iletisim" class="legal__cta-sm">{{ tt("İletişim") }}</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="legal__main">
      <header class="legal__hero">
        <p class="legal__eyebrow">{{ eyebrow }}</p>
        <h1>{{ title }}</h1>
        <p class="legal__lead">{{ lead }}</p>
        <p class="legal__updated">{{ tt("Son güncelleme:") }} {{ updated }}</p>
      </header>

      <article class="legal__body">
        <slot />
      </article>

      <nav class="legal__more" :aria-label="tt('Diğer yasal sayfalar')">
        <NuxtLink to="/gizlilik">{{ tt("Gizlilik politikası") }}</NuxtLink>
        <NuxtLink to="/kullanim-kosullari">{{ tt("Kullanım koşulları") }}</NuxtLink>
        <NuxtLink to="/cerez-politikasi">{{ tt("Çerez politikası") }}</NuxtLink>
        <NuxtLink to="/iletisim">{{ tt("İletişim") }}</NuxtLink>
      </nav>
    </main>
  </div>
</template>

<style scoped>
.legal {
  --legal-ink: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --legal-muted: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  --legal-accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  position: relative;
  min-height: 100vh;
  color: var(--legal-ink);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  background: color-mix(in srgb, #04070d var(--dk), #fff);
}

.legal__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}

.legal__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.18;
  filter: saturate(0.65) contrast(1.05);
}

.legal__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, color-mix(in srgb, rgba(4, 7, 13, 0.4) var(--dk), rgb(245 247 250 / 0.5)) 0%, color-mix(in srgb, #04070d var(--dk), rgb(245 247 250 / 1)) 72%),
    radial-gradient(70% 40% at 10% -5%, color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16)), transparent 55%);
}

.legal__nav,
.legal__main {
  position: relative;
  z-index: 1;
}

.legal__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: max(820px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1rem 1.25rem;
}

.legal__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  color: inherit;
  text-decoration: none;
  font-weight: 800;
}

.legal__brand img {
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.14);
}

.legal__nav-links {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem 0.85rem;
}

.legal__nav-links a {
  color: var(--legal-muted);
  text-decoration: none;
  font-size: 0.82rem;
  font-weight: 700;
}

.legal__nav-links a:hover,
.legal__nav-links a.router-link-active {
  color: var(--legal-accent);
}

.legal__cta-sm {
  padding: 0.3rem 0.65rem !important;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)) !important;
}

.legal__main {
  max-width: max(820px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 1.25rem 3.5rem;
}

.legal__hero {
  margin-bottom: 1.35rem;
}

.legal__eyebrow {
  margin: 0 0 0.45rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--legal-accent);
}

.legal__hero h1 {
  margin: 0;
  font-size: clamp(1.55rem, 3.5vw, 2.1rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

.legal__lead {
  margin: 0.75rem 0 0;
  max-width: 38rem;
  color: var(--legal-muted);
  font-size: 0.95rem;
  line-height: 1.55;
}

.legal__updated {
  margin: 0.65rem 0 0;
  font-size: 0.75rem;
  font-weight: 700;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.legal__body {
  padding: 1.15rem 1.2rem 1.25rem;
  border-radius: 1.15rem;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.78) var(--dk), rgb(255 255 255 / 0.78));
}

.legal__body :deep(h2) {
  margin: 1.35rem 0 0.45rem;
  font-size: 1.02rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}

.legal__body :deep(h2:first-child) {
  margin-top: 0;
}

.legal__body :deep(p),
.legal__body :deep(li) {
  margin: 0.35rem 0 0;
  color: color-mix(in oklab, #b6c2d2 var(--tk), #0b1220);
  font-size: 0.88rem;
  line-height: 1.6;
}

.legal__body :deep(ul) {
  margin: 0.35rem 0 0;
  padding-left: 1.15rem;
}

.legal__body :deep(a) {
  color: var(--legal-accent);
  font-weight: 700;
  text-decoration: none;
}

.legal__body :deep(a:hover) {
  text-decoration: underline;
}

.legal__body :deep(strong) {
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-weight: 800;
}

.legal__more {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem 0.85rem;
  margin-top: 1.25rem;
}

.legal__more a {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.78rem;
  font-weight: 700;
  text-decoration: none;
}

.legal__more a:hover {
  color: var(--legal-accent);
}
</style>
