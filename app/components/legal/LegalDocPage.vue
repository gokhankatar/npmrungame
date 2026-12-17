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
      <img
        src="/media/misc/auth-bg.jpg"
        alt=""
        class="legal__bg-img"
        width="1920"
        height="1080"
      />
      <div class="legal__veil" />
    </div>

    <header class="legal__nav">
      <NuxtLink to="/" class="legal__brand" aria-label="npmrungame anasayfa">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="36"
          height="36"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="legal__nav-links pnm-desktop" aria-label="Yasal menü">
        <NuxtLink to="/gizlilik">Gizlilik</NuxtLink>
        <NuxtLink to="/kullanim-kosullari">Koşullar</NuxtLink>
        <NuxtLink to="/cerez-politikasi">Çerezler</NuxtLink>
        <NuxtLink to="/iletisim" class="legal__cta-sm">İletişim</NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="legal__main">
      <header class="legal__hero">
        <p class="legal__eyebrow">{{ eyebrow }}</p>
        <h1>{{ title }}</h1>
        <p class="legal__lead">{{ lead }}</p>
        <p class="legal__updated">Son güncelleme: {{ updated }}</p>
      </header>

      <article class="legal__body">
        <slot />
      </article>

      <nav class="legal__more" aria-label="Diğer yasal sayfalar">
        <NuxtLink to="/gizlilik">Gizlilik politikası</NuxtLink>
        <NuxtLink to="/kullanim-kosullari">Kullanım koşulları</NuxtLink>
        <NuxtLink to="/cerez-politikasi">Çerez politikası</NuxtLink>
        <NuxtLink to="/iletisim">İletişim</NuxtLink>
      </nav>
    </main>
  </div>
</template>

<style scoped>
.legal {
  --legal-ink: #e8eef7;
  --legal-muted: #94a3b8;
  --legal-accent: #34d399;
  position: relative;
  min-height: 100vh;
  color: var(--legal-ink);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  background: #04070d;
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
    linear-gradient(180deg, rgba(4, 7, 13, 0.4) 0%, #04070d 72%),
    radial-gradient(70% 40% at 10% -5%, rgba(52, 211, 153, 0.16), transparent 55%);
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
  max-width: 820px;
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
  border: 1px solid rgba(255, 255, 255, 0.14);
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
  border: 1px solid rgba(52, 211, 153, 0.35);
  background: rgba(52, 211, 153, 0.1);
  color: #6ee7b7 !important;
}

.legal__main {
  max-width: 820px;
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
  color: #64748b;
}

.legal__body {
  padding: 1.15rem 1.2rem 1.25rem;
  border-radius: 1.15rem;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background: rgba(8, 12, 20, 0.78);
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
  color: #b6c2d2;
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
  color: #e8eef7;
  font-weight: 800;
}

.legal__more {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem 0.85rem;
  margin-top: 1.25rem;
}

.legal__more a {
  color: #64748b;
  font-size: 0.78rem;
  font-weight: 700;
  text-decoration: none;
}

.legal__more a:hover {
  color: var(--legal-accent);
}
</style>
