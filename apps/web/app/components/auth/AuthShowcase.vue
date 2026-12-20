<script setup lang="ts">
/** Giriş / kayıt ekranının sol tarafı: ne işe yarıyor, hesabım güvende mi? Kısa tutulur, form öne çıksın. */
import AuthFeatureCard from "~/components/auth/AuthFeatureCard.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";

const { tx } = useAppLocale();
</script>

<template>
  <section class="ash" aria-labelledby="ash-title">
    <h2 id="ash-title" class="ash__title">{{ tx("auth.hero.title") }}</h2>
    <p class="ash__lead">{{ tx("auth.hero.subtitle") }}</p>
    <AuthFeatureCard class="ash__card" />
    <NuxtLink to="/kesfet" class="ash__peek">
      {{ tx("auth.peek") }}
      <v-icon icon="mdi-arrow-right" size="18" />
    </NuxtLink>
  </section>
</template>

<style scoped>
.ash {
  width: 100%;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.ash__title {
  margin: 0;
  max-width: 34rem;
  font-size: clamp(2rem, 4vw, 3.4rem);
  font-weight: 850;
  letter-spacing: -0.035em;
  line-height: 1.06;
  text-wrap: balance;
}
.ash__lead {
  margin: 1.1rem 0 0;
  max-width: 30rem;
  font-size: 1.05rem;
  line-height: 1.55;
  color: color-mix(in oklab, rgb(226 232 240 / 0.92) var(--tn), rgb(11 18 32 / 1));
}
.ash__card {
  margin-top: 2rem;
}
.ash__peek {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.9rem;
  padding: 0.4rem 0;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  font-size: 0.95rem;
  font-weight: 750;
  text-decoration: none;
}
.ash__peek :deep(.v-icon) {
  transition: transform 0.2s ease;
}
.ash__peek:hover :deep(.v-icon) {
  transform: translateX(3px);
}
</style>
