<script setup lang="ts">
/** Dalgalanan Türk bayrağı (süs). Bayrak dikey şeritlere bölünür, şeritler sırayla iner kalkar */
const STRIPS = 24;
</script>

<template>
  <span class="wf" aria-hidden="true">
    <i v-for="n in STRIPS" :key="n" :style="{ '--n': n - 1, '--amp': `${(0.5 + (n / STRIPS) * 2.5).toFixed(2)}px` }" />
  </span>
</template>

<style scoped>
.wf { --w: 78px; --h: 52px; --s: calc(var(--w) / 24); display: flex; width: var(--w); height: var(--h); filter: drop-shadow(0 8px 14px rgb(227 10 23 / 0.35)); }
.wf i {
  flex: none;
  width: calc(var(--s) + 0.6px);
  height: 100%;
  margin-right: -0.6px;
  /* Ölçüler Türk Bayrağı Kanunu'ndaki oranlarda (1,5 × 1) */
  background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1200 800'%3E%3Cpath fill='%23e30a17' d='M0 0h1200v800H0z'/%3E%3Ccircle cx='425' cy='400' r='200' fill='%23fff'/%3E%3Ccircle cx='475' cy='400' r='160' fill='%23e30a17'/%3E%3Cpath fill='%23fff' d='m583.334 400 180.901 58.779-111.804-153.885v190.212l111.804-153.885z'/%3E%3C/svg%3E") calc(var(--n) * var(--s) * -1) 0 / var(--w) var(--h) no-repeat;
  animation: wf 1.1s ease-in-out calc(var(--n) * -75ms) infinite alternate-reverse;
}
.wf i:first-child { border-radius: 3px 0 0 3px; }
.wf i:last-child { margin-right: 0; border-radius: 0 3px 3px 0; }
@keyframes wf {
  from { transform: translateY(calc(var(--amp) * -1)); filter: brightness(1.1); }
  to { transform: translateY(var(--amp)); filter: brightness(0.84); }
}
@media (max-width: 720px) { .wf { --w: 63px; --h: 42px; } }
@media (prefers-reduced-motion: reduce) { .wf i { animation: none; } }
</style>
