<script setup lang="ts">
import AuthPlatformDrift from "~/components/auth/AuthPlatformDrift.vue";
import AuthShowcase from "~/components/auth/AuthShowcase.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAppTheme } from "~/composables/ui/useAppTheme";

const { tx } = useAppLocale();
const { theme } = useAppTheme();

const TRUST = [
  { key: "password", icon: "mdi-shield-lock-outline" },
  { key: "privacy", icon: "mdi-eye-settings-outline" },
  { key: "free", icon: "mdi-gift-outline" },
] as const;
</script>

<template>
  <div class="auth-screen" :data-theme="theme">
    <div class="auth-bg" aria-hidden="true">
      <CommonDailyBackdrop class="auth-bg__img" />
      <div class="auth-bg__grad auth-bg__grad--t" />
      <div class="auth-bg__grad auth-bg__grad--r" />
      <AuthPlatformDrift />
    </div>

    <div class="auth-shell">
      <div class="auth-prefs">
        <NuxtLink to="/" class="auth-home">
          <v-icon icon="mdi-arrow-left" size="16" />
          {{ tx("auth.goHome") }}
        </NuxtLink>
        <CommonAppPreferences variant="dropdown" />
      </div>

      <div class="auth-main">
        <div class="auth-card">
          <slot />
        </div>
        <AuthShowcase class="auth-show" />
      </div>

      <ul class="auth-trust">
        <li v-for="t in TRUST" :key="t.key">
          <v-icon :icon="t.icon" size="17" aria-hidden="true" />
          {{ tx(`auth.trust.${t.key}`) }}
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.auth-screen {
  position: relative;
  min-height: 100vh;
  min-height: 100dvh;
  background: color-mix(in srgb, #020617 var(--dk), #fff);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.auth-bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.auth-bg__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.45;
}

.auth-bg__grad {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.auth-bg__grad--t {
  background: linear-gradient(
    to top,
    rgb(2 44 34 / 0.88),
    rgb(15 23 42 / 0.5),
    rgb(15 23 42 / 0.4)
  );
}

.auth-bg__grad--r {
  background: linear-gradient(
    to right,
    rgb(2 6 23 / 0.82),
    rgb(2 6 23 / 0.35),
    rgb(2 6 23 / 0.42)
  );
}

/* Açık tema: görsel hafif bir doku, zemin açık (diğer sayfalarla aynı) */
.auth-screen[data-theme="light"] {
  background: var(--app-bg, #f5f7fa);
}

.auth-screen[data-theme="light"] .auth-bg__img {
  opacity: 0.1;
}

.auth-screen[data-theme="light"] .auth-bg__grad--t {
  background: radial-gradient(60rem 40rem at 85% 10%, rgb(37 99 235 / 0.12), transparent 70%);
}

.auth-screen[data-theme="light"] .auth-bg__grad--r {
  background: none;
}

.auth-shell {
  position: relative;
  z-index: 10;
  display: flex;
  min-height: 100vh;
  min-height: 100dvh;
  flex-direction: column;
}

.auth-prefs {
  position: relative;
  z-index: 30;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.75rem 1rem 0;
}

.auth-home {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: rgb(var(--ink) / calc(0.72 + var(--ia)));
  text-decoration: none;
  font-size: 0.88rem;
  font-weight: 650;
}

.auth-home:hover {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.auth-main {
  position: relative;
  z-index: 10;
  display: flex;
  flex: 1;
  flex-direction: column;
  padding: 1.5rem 1rem;
}

.auth-trust {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem 1.75rem;
  margin: 0;
  padding: 0 1rem 1.25rem;
  list-style: none;
  font-size: 0.8rem;
  font-weight: 600;
  color: color-mix(in oklab, rgb(203 213 225) var(--tn), #0b1220);
}

.auth-trust li {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.auth-trust :deep(.v-icon) {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

/* Tanıtım yalnızca iki sütuna yer olan ekranda; mobil/tablette sadece form */
.auth-show {
  display: none;
}

.auth-card {
  width: 100%;
  max-width: 28rem;
  margin: auto;
  padding: 1.75rem;
  border-radius: 1.5rem;
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  /* Dark default — data-theme ile light override */
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgb(15 23 42 / 0.72) var(--dk), rgb(255 255 255 / 0.72));
  box-shadow:
    0 25px 50px -12px rgb(0 0 0 / calc(0.45 * var(--sh))),
    0 0 0 1px rgb(var(--ink) / 0.08);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.auth-screen[data-theme="light"] .auth-card {
  border: 1px solid rgb(15 23 42 / 0.08);
  background: rgb(255 255 255 / 0.94);
  box-shadow: 0 25px 50px -20px rgb(15 23 42 / 0.2);
  color: #0f172a;
}

@media (min-width: 640px) {
  .auth-prefs {
    padding-left: 2rem;
    padding-right: 2rem;
  }

  .auth-main {
    padding-left: 2rem;
    padding-right: 2rem;
  }

  .auth-card {
    padding: 1.75rem 2rem;
  }
}

@media (min-width: 1024px) {
  .auth-prefs {
    padding: 1.25rem 2.5rem 0;
  }

  .auth-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 28rem);
    align-items: center;
    gap: clamp(2rem, 5vw, 5rem);
    width: 100%;
    max-width: 88rem;
    margin: 0 auto;
    padding: 1.25rem 2.5rem;
  }

  /* Form önce okunur (DOM), geniş ekranda sağda durur */
  .auth-card {
    grid-column: 2;
    grid-row: 1;
    margin: 0;
  }

  .auth-show {
    display: block;
    grid-column: 1;
    grid-row: 1;
    margin: 0;
    max-width: 40rem;
  }
}
</style>
