<script setup lang="ts">
/** Giriş ekranının arka planı: platform logoları soluk ve ağır ağır süzülür. Hareket azaltma açıksa sabit durur. */
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

/** x, y: ekranın yüzdesi · s: boyut (rem) · d: tur süresi (sn) */
const LOGOS = [
  { icon: "mdi-steam", x: 20, y: -5, s: 12, d: 34 },
  { icon: "mdi-sony-playstation", x: 37, y: 58, s: 16, d: 42 },
  { icon: "mdi-microsoft-xbox", x: 47, y: 14, s: 10, d: 30 },
  { icon: EPIC_GAMES_ICON, x: 12, y: 68, s: 10, d: 38 },
  { icon: "mdi-nintendo-switch", x: 84, y: 66, s: 12, d: 36 },
];
</script>

<template>
  <div class="apd" aria-hidden="true">
    <span
      v-for="(l, i) in LOGOS"
      :key="l.icon"
      class="apd__logo"
      :style="{ left: `${l.x}%`, top: `${l.y}%`, '--s': `${l.s}rem`, animationDuration: `${l.d}s`, animationDelay: `${i * -7}s` }"
    >
      <v-icon :icon="l.icon" />
    </span>
  </div>
</template>

<style scoped>
.apd {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.apd__logo {
  position: absolute;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  opacity: 0.1;
  animation: apd-drift ease-in-out infinite alternate;
  will-change: transform;
}
.apd__logo :deep(.v-icon) {
  width: var(--s);
  height: var(--s);
  font-size: var(--s);
}
@keyframes apd-drift {
  0% {
    transform: translate3d(-1.5rem, 1.5rem, 0) rotate(-9deg);
  }
  50% {
    transform: translate3d(2.5rem, -1rem, 0) rotate(4deg);
  }
  100% {
    transform: translate3d(0.5rem, -3rem, 0) rotate(10deg);
  }
}
@media (max-width: 1023px) {
  .apd__logo {
    opacity: 0.07;
  }
  .apd__logo :deep(.v-icon) {
    width: calc(var(--s) * 0.6);
    height: calc(var(--s) * 0.6);
    font-size: calc(var(--s) * 0.6);
  }
}
@media (prefers-reduced-motion: reduce) {
  .apd__logo {
    animation: none;
  }
}
</style>
