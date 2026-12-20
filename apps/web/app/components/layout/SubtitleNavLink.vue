<script setup lang="ts">
/** Üst menüdeki "Türkçe Altyazı" bağlantısı. Geniş ekranda en solda çip olarak, mobil menüde düz satır */
defineProps<{ chip?: boolean }>();
</script>

<template>
  <NuxtLink to="/turkce-altyazi" class="snl" :class="{ 'snl--chip': chip }">
    <v-icon v-if="chip" icon="mdi-subtitles-outline" size="16" />
    <span class="snl__text">{{ tt("Türkçe Altyazı") }}<span class="snl__soon">{{ tt("Yakında") }}</span></span>
  </NuxtLink>
</template>

<style scoped>
.snl {
  white-space: nowrap;
}
.snl__text {
  position: relative;
}
.snl.snl--chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-right: 0.5rem;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #ea580c 50%, transparent);
  background: color-mix(in srgb, #ea580c 10%, transparent);
  transition: background 0.15s;
}
.snl.snl--chip:hover {
  background: color-mix(in srgb, #ea580c 20%, transparent);
}
.snl--chip .snl__text {
  position: static;
}
.snl--chip .snl__soon {
  right: -0.7rem;
  bottom: calc(100% - 0.6rem);
}
/* Yazının sağ üst köşesine hafif eğik yapıştırılmış etiket */
.snl__soon {
  position: absolute;
  right: -1.1rem;
  bottom: calc(100% - 0.2rem);
  transform: rotate(9deg);
  overflow: hidden;
  padding: 0.12rem 0.4rem;
  border-radius: 999px;
  background: linear-gradient(100deg, #ea580c, #dc2626);
  color: #fff;
  font-size: 0.58rem;
  font-weight: 850;
  line-height: 1.25;
  animation: snl-pulse 2.4s ease-out infinite;
}
.snl__soon::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / 0.55) 50%, transparent 70%);
  transform: translateX(-110%);
  animation: snl-shine 2.4s ease-in-out infinite;
}
@keyframes snl-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(234 88 12 / 0.55);
  }
  60%,
  100% {
    box-shadow: 0 0 0 0.5rem rgb(234 88 12 / 0);
  }
}
@keyframes snl-shine {
  45%,
  100% {
    transform: translateX(110%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .snl__soon,
  .snl__soon::after {
    animation: none;
  }
}
</style>
