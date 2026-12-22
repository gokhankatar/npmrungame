<script setup lang="ts">
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
definePageMeta({
  layout: false,
});

const route = useRoute();
const navOpen = ref(false);

function closeNav() {
  navOpen.value = false;
}

watch(navOpen, (open) => {
  if (!import.meta.client) return;
  document.documentElement.style.overflow = open ? "hidden" : "";
});

watch(
  () => route.path,
  () => closeNav()
);

onUnmounted(() => {
  if (import.meta.client) document.documentElement.style.overflow = "";
});
</script>

<template>
  <div class="t9">
    <header class="t9__nav">
      <NuxtLink to="/" class="t9__brand">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="36"
          height="36"
        />
        npmrungame
      </NuxtLink>
      <button
        type="button"
        class="t9__menu-btn"
        :aria-expanded="navOpen"
        aria-controls="t9-nav-panel"
        :aria-label="navOpen ? tt('Menüyü kapat') : tt('Menüyü aç')"
        @click="navOpen = !navOpen"
      >
        <v-icon :icon="navOpen ? 'mdi-close' : 'mdi-menu'" size="22" />
      </button>
      <nav class="t9__nav-links t9__nav-links--desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <SubtitleNavLink chip />
        <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
        <NuxtLink to="/basla" class="t9__pill">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
    </header>

    <div
      v-if="navOpen"
      id="t9-nav-panel"
      class="t9__nav-sheet"
      role="dialog"
      aria-modal="true"
      :aria-label="tt('Menü')"
    >
      <div class="t9__nav-sheet__head">
        <NuxtLink to="/" class="t9__brand" @click="closeNav">
          <img
            src="/media/brand/oyuntakip-logo.png"
            alt=""
            width="36"
            height="36"
          />
          npmrungame
        </NuxtLink>
        <button
          type="button"
          class="t9__menu-btn"
          :aria-label="tt('Menüyü kapat')"
          @click="closeNav"
        >
          <v-icon icon="mdi-close" size="22" />
        </button>
      </div>
      <nav class="t9__nav-sheet__links" :aria-label="tt('Mobil menü')">
        <NuxtLink to="/kesfet" @click="closeNav">{{ tt("Keşfet") }}</NuxtLink>
        <GiftNavLink @click="closeNav" />
        <SubtitleNavLink @click="closeNav" />
        <NuxtLink to="/basla" class="t9__pill" @click="closeNav">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
      <div class="t9__nav-sheet__prefs">
        <CommonAppPreferences variant="inline" />
      </div>
    </div>

    <main class="t9__main">
      <p class="t9__eyebrow">Top 9</p>
      <h1>{{ tt("En sevdiğin 9 oyunu tek karede paylaş") }}</h1>
      <p class="t9__lead">
        {{ tt("3×3 ızgarada oyunlarını seç, başlık koy, görsel indir veya link olarak paylaş. Liste herkese açık slug ile yayınlanır.") }}
      </p>

      <div class="t9__actions">
        <NuxtLink to="/basla" class="t9__btn t9__btn--primary">
          {{ tt("Başla") }}
          <v-icon icon="mdi-arrow-right" size="18" />
        </NuxtLink>
      </div>

      <section>
        <h2>{{ tt("Nasıl çalışır?") }}</h2>
        <ol>
          <li>{{ tt("Başla ile panele gir") }}</li>
          <li>{{ tt("Top 9 stüdyosunu aç") }}</li>
          <li>{{ tt("Dokuz oyunu seç, kaydet ve paylaş") }}</li>
        </ol>
      </section>
    </main>
  </div>
</template>

<style scoped>
.t9 {
  min-height: 100vh;
  background:
    radial-gradient(ellipse 60% 45% at 80% 0%, color-mix(in srgb, rgb(52 211 153 / 0.2) var(--gk), rgb(37 99 235 / 0.2)), transparent),
    linear-gradient(160deg, color-mix(in srgb, #0a1220 var(--dk), #fff), color-mix(in srgb, #070b14 var(--dk), #fff) 55%);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: Montserrat, system-ui, sans-serif;
}

.t9__nav {
  position: relative;
  z-index: 30;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  max-width: max(760px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1.25rem 1.25rem 0;
}

.t9__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  text-decoration: none;
  font-weight: 800;
}

.t9__brand img {
  border-radius: 0.55rem;
}

.t9__menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  margin-left: auto;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
  position: relative;
  z-index: 60;
}

.t9__nav-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.85rem;
  align-items: center;
}

.t9__nav-links a {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.7) var(--tn), rgb(11 18 32 / 0.9));
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
}

.t9__pill {
  display: inline-flex !important;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.95rem 0.45rem 0.75rem;
  border-radius: 999px;
  font-weight: 800 !important;
  letter-spacing: -0.02em;
  color: color-mix(in srgb, #04150e var(--gk), #fff) !important;
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%, color-mix(in srgb, #34d399 var(--gk), var(--gb)) 45%, color-mix(in srgb, #10b981 var(--gk), var(--gb)) 100%);
  border: 1px solid rgb(var(--ink) / 0.22);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25)),
    0 8px 20px color-mix(in srgb, rgba(16, 185, 129, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  transition:
    transform 0.15s ease,
    filter 0.15s ease;
  text-decoration: none;
}

.t9__pill:hover {
  color: #04150e !important;
  filter: brightness(1.06);
  transform: translateY(-1px);
}

.t9__nav-sheet {
  display: none;
}

@media (max-width: 720px) {
  .t9__menu-btn {
    display: inline-flex;
  }

  .t9__nav-links--desktop {
    display: none !important;
  }

  .t9__nav-sheet {
    display: flex;
    flex-direction: column;
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 100dvh;
    z-index: 50;
    padding: 1.15rem 1.25rem 2rem;
    background: color-mix(in srgb, #070b14 var(--dk), #fff);
    box-sizing: border-box;
  }

  .t9__nav-sheet__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .t9__nav-sheet__links {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    flex: 1;
  }

  .t9__nav-sheet__links a {
    display: flex;
    align-items: center;
    padding: 1rem 1rem;
    border-radius: 0.9rem;
    color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
    text-decoration: none;
    font-size: 1.15rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    border: 1px solid rgb(var(--ink) / 0.08);
    background: rgb(var(--ink) / 0.03);
  }

  .t9__nav-sheet__links .t9__pill {
    justify-content: center;
    margin-top: 0.75rem;
    min-height: 3rem;
    border-radius: 0.9rem;
    color: color-mix(in srgb, #04150e var(--gk), #fff) !important;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%,
      color-mix(in srgb, #34d399 var(--gk), var(--gb)) 45%,
      color-mix(in srgb, #10b981 var(--gk), var(--gb)) 100%
    ) !important;
  }

  .t9__nav-sheet__links .t9__pill :deep(.v-icon) {
    color: #04150e;
  }

  .t9__nav-sheet__prefs {
    margin-top: auto;
    padding-top: 1.25rem;
    padding-bottom: env(safe-area-inset-bottom, 0);
  }
}

.t9__main {
  max-width: max(760px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 2.75rem 1.25rem 4rem;
}

.t9__eyebrow {
  margin: 0;
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.t9__main h1 {
  margin: 0.5rem 0 0;
  font-size: clamp(1.85rem, 5vw, 2.55rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.1;
}

.t9__lead {
  margin: 1rem 0 0;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.72) var(--tn), rgb(11 18 32 / 0.92));
  line-height: 1.6;
  font-size: 1.05rem;
}

.t9__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  margin-top: 1.5rem;
}

.t9__btn {
  display: inline-flex;
  align-items: center;
  min-height: 2.7rem;
  padding: 0.55rem 1.1rem;
  border-radius: 0.8rem;
  text-decoration: none;
  font-weight: 700;
  border: 1px solid rgb(var(--ink) / 0.18);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.t9__btn--primary {
  background: linear-gradient(135deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb)));
  border: none;
  color: color-mix(in srgb, #062016 var(--gk), #fff);
}

.t9__main section {
  margin-top: 2.25rem;
}

.t9__main h2 {
  margin: 0 0 0.65rem;
  font-size: 1.15rem;
  font-weight: 800;
}

.t9__main ol {
  margin: 0;
  padding-left: 1.2rem;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.75) var(--tn), rgb(11 18 32 / 0.95));
  line-height: 1.7;
}
</style>
