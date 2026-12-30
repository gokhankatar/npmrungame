<script setup lang="ts">
import PublicNavBar from "~/components/layout/PublicNavBar.vue";
definePageMeta({
  layout: false,
});

const features = [
  {
    icon: "mdi-gamepad-variant-outline",
    title: tt("Oyun listeleri"),
    text: tt("Oynadığın, bitirdiğin ve sıradaki oyunları tek panelde tut."),
  },
  {
    icon: "mdi-trophy-outline",
    title: tt("Başarımlar & süre"),
    text: tt("Kaç saat oynadığını ve başarımlarını platformlar arasında gör."),
  },
  {
    icon: "mdi-card-account-details-outline",
    title: tt("Oyuncu kartı"),
    text: tt("Seviyeni ve istatistiklerini kartında topla, paylaş."),
  },
  {
    icon: "mdi-compare-horizontal",
    title: tt("Oyuncularla kıyasla"),
    text: tt("Keşfet’te diğer oyuncuları bul, arkadaş ekle, kendini kıyasla."),
  },
  {
    icon: "mdi-steam",
    title: "Steam hub",
    text: tt("Kütüphane, başarımlar ve yıllık özet — Steam bağlayınca."),
  },
  {
    icon: "mdi-view-grid-outline",
    title: "Top 9",
    text: tt("En sevdiğin 9 oyunu seç, görsel üret ve paylaş."),
  },
] as const;
</script>

<template>
  <div class="about">
    <div class="about__bg" aria-hidden="true">
      <CommonDailyBackdrop class="about__bg-img" />
      <div class="about__veil" />
    </div>

    <header class="about__nav">
      <NuxtLink to="/" class="about__brand" :aria-label="tt('npmrungame anasayfa')">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="40"
          height="40"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <PublicNavBar />
    </header>

    <main class="about__main">
      <section class="about__hero">
        <div class="about__hero-copy">
          <p class="about__eyebrow">{{ tt("Hakkımızda") }}</p>
          <h1>{{ tt("npmrungame nedir?") }}</h1>
          <p class="about__lead">
            {{ tt("npmrungame bir oyun takip uygulaması. Tüm platformlardaki oyunlarını, başarımlarını ve oynama sürelerini tek panelde toplar; kaç saat oynadığını ve hangi seviyede olduğunu gösterir. Oyuncu kartını paylaşabilir, diğer oyuncularla kıyaslayabilirsin.") }}
          </p>
          <div class="about__actions">
            <NuxtLink to="/basla" class="about__btn">
              <span class="about__btn-glow" aria-hidden="true" />
              <span>{{ tt("Başla") }}</span>
              <v-icon icon="mdi-arrow-right" size="20" />
            </NuxtLink>
            <a
              href="https://www.youtube.com/@npmrungame"
              class="about__btn-ghost"
              target="_blank"
              rel="noopener noreferrer"
            >
              <v-icon icon="mdi-youtube" size="20" />
              YouTube
            </a>
          </div>
        </div>

        <aside class="about__portrait" aria-hidden="true">
          <img
            src="/media/brand/oyuntakip-logo.png"
            alt=""
            width="280"
            height="280"
          />
          <div class="about__portrait-meta">
            <strong>npmrungame</strong>
            <span>{{ tt("Oyun takip uygulaması") }}</span>
          </div>
        </aside>
      </section>

      <section class="about__section" aria-labelledby="about-feat">
        <h2 id="about-feat">{{ tt("Ne yapabilirsin?") }}</h2>
        <p class="about__section-lead">
          {{ tt("Oyunların, başarımların ve oynama sürelerin tek yerde — dağınık notlara gerek yok.") }}
        </p>
        <div class="about__grid">
          <article v-for="f in features" :key="f.title" class="about__feat">
            <span class="about__feat-ico">
              <v-icon :icon="f.icon" size="22" />
            </span>
            <h3>{{ f.title }}</h3>
            <p>{{ f.text }}</p>
          </article>
        </div>
      </section>

      <section class="about__section" aria-labelledby="about-links">
        <h2 id="about-links">{{ tt("Hızlı bağlantılar") }}</h2>
        <ul class="about__sitelinks">
          <li>
            <NuxtLink to="/en-cok-oynananlar">
              <span class="about__sl-name">{{ tt("En çok oynananlar") }}</span>
              <span class="about__sl-desc">{{ tt("Kim hangi oyunda kaç saat geçirdi") }}</span>
            </NuxtLink>
          </li>
          <li>
            <NuxtLink to="/top-9">
              <span class="about__sl-name">Top 9</span>
              <span class="about__sl-desc">{{ tt("3×3 listen nasıl çalışır") }}</span>
            </NuxtLink>
          </li>
          <li>
            <NuxtLink to="/">
              <span class="about__sl-name">{{ tt("Anasayfa") }}</span>
              <span class="about__sl-desc">{{ tt("Tanıtım ve panele giriş") }}</span>
            </NuxtLink>
          </li>
          <li>
            <a
              href="https://www.youtube.com/@npmrungame"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span class="about__sl-name">YouTube</span>
              <span class="about__sl-desc">{{ tt("En yeni AAA oyun içerikleri") }}</span>
            </a>
          </li>
        </ul>
      </section>
    </main>
  </div>
</template>

<style scoped>
.about {
  --ink: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --muted: rgb(var(--ink) / 0.68);
  --accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  position: relative;
  min-height: 100vh;
  color: var(--ink);
  font-family: Montserrat, system-ui, sans-serif;
  overflow-x: hidden;
}

.about__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
}

.about__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.04);
  filter: saturate(1.05) contrast(1.05);
}

.about__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, color-mix(in srgb, rgb(7 11 20 / 0.78) var(--dk), rgb(245 247 250 / 0.88)) 0%, color-mix(in srgb, rgb(7 11 20 / 0.9) var(--dk), rgb(245 247 250 / 1)) 50%, color-mix(in srgb, #070b14 var(--dk), rgb(245 247 250 / 1)) 100%),
    radial-gradient(ellipse 70% 45% at 15% 0%, color-mix(in srgb, rgb(16 185 129 / 0.22) var(--gk), rgb(37 99 235 / 0.22)), transparent 55%);
}

.about__nav,
.about__main {
  position: relative;
  z-index: 1;
}

.about__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: max(980px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.25rem 1.25rem 0;
}

.about__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  text-decoration: none;
  font-weight: 800;
  letter-spacing: -0.03em;
}

.about__brand img {
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 0.65rem;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.18);
}

@media (max-width: 720px) {

  .about__nav {
    position: relative;
    z-index: 30;
  }
}

.about__main {
  max-width: max(980px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 2rem 1.25rem 4rem;
}

.about__hero {
  display: grid;
  grid-template-columns: 1.35fr 0.85fr;
  gap: 2rem;
  align-items: center;
  padding: 1.5rem 0 2.5rem;
  animation: about-rise 0.65s ease both;
}

@media (max-width: 820px) {
  .about__hero {
    grid-template-columns: 1fr;
  }

  .about__portrait {
    order: -1;
    max-width: 220px;
    margin: 0 auto;
  }
}

.about__eyebrow {
  margin: 0;
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.about__hero h1 {
  margin: 0.55rem 0 0;
  font-size: clamp(2rem, 5vw, 3rem);
  font-weight: 900;
  letter-spacing: -0.045em;
  line-height: 1.05;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.about__lead {
  margin: 1rem 0 0;
  max-width: 36rem;
  color: var(--muted);
  line-height: 1.65;
  font-size: 1.05rem;
}

.about__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.about__btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  overflow: hidden;
  isolation: isolate;
  min-height: 3rem;
  padding: 0.75rem 1.4rem;
  border-radius: 999px;
  text-decoration: none;
  font-weight: 800;
  color: color-mix(in srgb, #04150e var(--gk), #fff);
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%, color-mix(in srgb, #34d399 var(--gk), var(--gb)) 42%, color-mix(in srgb, #059669 var(--gk), var(--gb)) 100%);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35)),
    0 14px 36px color-mix(in srgb, rgba(16, 185, 129, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  transition:
    transform 0.2s ease,
    filter 0.2s ease;
}

.about__btn:hover {
  transform: translateY(-2px);
  filter: brightness(1.05);
}

.about__btn-glow {
  position: absolute;
  inset: -40% -20%;
  background: linear-gradient(
    115deg,
    transparent 30%,
    rgba(255, 255, 255, 0.4) 48%,
    transparent 62%
  );
  animation: about-shine 2.8s ease-in-out infinite;
  pointer-events: none;
}

.about__btn span,
.about__btn :deep(.v-icon) {
  position: relative;
  z-index: 1;
}

.about__btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 3rem;
  padding: 0.7rem 1.15rem;
  border-radius: 999px;
  text-decoration: none;
  font-weight: 700;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border: 1px solid rgb(var(--ink) / 0.2);
  background: rgb(var(--ink) / 0.05);
  transition: border-color 0.15s ease, background 0.15s ease;
}

.about__btn-ghost:hover {
  border-color: rgb(var(--ink) / 0.4);
  background: rgb(var(--ink) / 0.08);
}

.about__portrait {
  position: relative;
  justify-self: end;
  width: min(100%, 280px);
  animation: about-rise 0.7s ease 0.08s both;
}

.about__portrait img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 1.4rem;
  border: 1px solid rgb(var(--ink) / 0.14);
  box-shadow:
    0 24px 60px rgb(0 0 0 / calc(0.45 * var(--sh))),
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.about__portrait-meta {
  position: absolute;
  left: 0.85rem;
  right: 0.85rem;
  bottom: 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  background: color-mix(in srgb, rgba(7, 11, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  backdrop-filter: blur(10px);
  border: 1px solid rgb(var(--ink) / 0.1);
}

.about__portrait-meta strong {
  font-size: 0.95rem;
  letter-spacing: -0.02em;
}

.about__portrait-meta span {
  font-size: 0.78rem;
  color: var(--muted);
}

.about__section {
  margin-top: 0.5rem;
  padding-top: 1.75rem;
  animation: about-rise 0.7s ease 0.12s both;
}

.about__section h2 {
  margin: 0;
  font-size: clamp(1.25rem, 3vw, 1.55rem);
  font-weight: 800;
  letter-spacing: -0.03em;
}

.about__section-lead {
  margin: 0.4rem 0 0;
  color: var(--muted);
  max-width: 34rem;
}

.about__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
  margin-top: 1.25rem;
}

@media (max-width: 640px) {
  .about__grid {
    grid-template-columns: 1fr;
  }
}

.about__feat {
  padding: 1.15rem 1.2rem;
  border-radius: 1rem;
  background: rgb(var(--ink) / 0.04);
  border: 1px solid rgb(var(--ink) / 0.08);
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.about__feat:hover {
  background: color-mix(in srgb, rgba(52, 211, 153, 0.07) var(--gk), rgb(37 99 235 / 0.07));
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.32) var(--gk), rgb(37 99 235 / 0.32));
}

.about__feat-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 0.7rem;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: var(--accent);
  margin-bottom: 0.7rem;
}

.about__feat h3 {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 750;
}

.about__feat p {
  margin: 0.35rem 0 0;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.45;
}

.about__sitelinks {
  list-style: none;
  margin: 1.1rem 0 0;
  padding: 0;
  border: 1px solid rgb(var(--ink) / 0.08);
  border-radius: 1rem;
  overflow: hidden;
  background: rgb(var(--ink) / 0.03);
}

.about__sitelinks li + li {
  border-top: 1px solid rgb(var(--ink) / 0.08);
}

.about__sitelinks a {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.95rem 1.15rem;
  text-decoration: none;
  color: inherit;
}

.about__sitelinks a:hover {
  background: rgb(var(--ink) / 0.04);
}

.about__sl-name {
  font-weight: 750;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.about__sl-desc {
  font-size: 0.86rem;
  color: var(--muted);
}

@keyframes about-rise {
  from {
    opacity: 0;
    transform: translateY(12px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes about-shine {
  0%,
  55% {
    transform: translateX(-70%);
  }
  100% {
    transform: translateX(70%);
  }
}
/* Ortak menü sığsın diye üst şerit içerikten geniş */
.about__nav { max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px)); }
</style>
