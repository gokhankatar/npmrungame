<script setup lang="ts">
/** Giriş / kayıt ekranı tanıtımı: uygulama ne yapıyor, hesabım güvende mi, önce göz atabilir miyim? */
import AuthPanelScene from "~/components/auth/AuthPanelScene.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";

const { tx } = useAppLocale();

const TRUST = [
  { key: "password", icon: "mdi-shield-lock-outline" },
  { key: "privacy", icon: "mdi-eye-settings-outline" },
  { key: "free", icon: "mdi-gift-outline" },
] as const;
</script>

<template>
  <section class="ash" aria-labelledby="ash-title">
    <h2 id="ash-title" class="ash__title">{{ tx("auth.hero.title") }}</h2>
    <p class="ash__lead">{{ tx("auth.hero.subtitle") }}</p>

    <AuthPanelScene class="ash__scene" />

    <ul class="ash__trust">
      <li v-for="t in TRUST" :key="t.key">
        <span class="ash__trust-ico" aria-hidden="true"><v-icon :icon="t.icon" size="20" /></span>
        <span class="ash__trust-copy">
          <strong>{{ tx(`auth.trust.${t.key}.title`) }}</strong>
          <span>{{ tx(`auth.trust.${t.key}.text`) }}</span>
        </span>
      </li>
    </ul>

    <NuxtLink to="/kesfet" class="ash__peek">
      <v-icon icon="mdi-compass-outline" size="18" />
      {{ tx("auth.peek") }}
      <v-icon icon="mdi-arrow-right" size="18" />
    </NuxtLink>
  </section>
</template>

<style scoped>
.ash {
  width: 100%;
  max-width: 40rem;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.ash ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.ash__title {
  margin: 0;
  font-size: clamp(1.6rem, 3.4vw, 2.75rem);
  font-weight: 850;
  letter-spacing: -0.03em;
  line-height: 1.1;
  text-wrap: balance;
}
.ash__lead {
  margin: 0.9rem 0 0;
  max-width: 34rem;
  font-size: 1.02rem;
  line-height: 1.55;
  color: color-mix(in oklab, rgb(226 232 240 / 0.92) var(--tn), rgb(11 18 32 / 1));
}
.ash__scene {
  margin-top: 1.6rem;
}
.ash__trust {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  margin-top: 1.1rem !important;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgb(2 6 23 / 0.6) var(--dk), rgb(255 255 255 / 0.6));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
.ash__trust li {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-width: 0;
  padding: 1rem 0.9rem;
  text-align: center;
}
.ash__trust li + li {
  border-left: 1px solid rgb(var(--ink) / 0.1);
}
.ash__trust-ico {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 0.7rem;
  background: color-mix(in srgb, rgb(52 211 153 / 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.ash__trust-copy strong {
  display: block;
  font-size: 0.88rem;
  font-weight: 800;
  line-height: 1.3;
}
.ash__trust-copy span {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.78rem;
  line-height: 1.4;
  text-wrap: balance;
  color: color-mix(in oklab, rgb(203 213 225 / 0.9) var(--tn), rgb(11 18 32 / 1));
}
.ash__peek {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 1.1rem;
  padding: 0.65rem 1.1rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgb(110 231 183 / 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgb(52 211 153 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  font-size: 0.92rem;
  font-weight: 750;
  text-decoration: none;
  transition: background-color 0.2s ease, border-color 0.2s ease;
}
.ash__peek:hover {
  background: color-mix(in srgb, rgb(52 211 153 / 0.18) var(--gk), rgb(37 99 235 / 0.18));
  border-color: color-mix(in srgb, rgb(110 231 183 / 0.7) var(--gk), rgb(37 99 235 / 0.7));
}
.ash__peek :deep(.v-icon:last-child) {
  transition: transform 0.2s ease;
}
.ash__peek:hover :deep(.v-icon:last-child) {
  transform: translateX(3px);
}
</style>
