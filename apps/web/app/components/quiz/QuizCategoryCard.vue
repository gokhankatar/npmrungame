<script setup lang="ts">
/** Film / dizi kategorisi: üst üste üç afiş, simge ve kaç quizin hazır olduğu. */
import type { QuizCategory } from "~/utils/quiz/quizMedia";

defineProps<{ category: QuizCategory; posters: string[]; total: number; ready: number; to: object }>();
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
</script>

<template>
  <NuxtLink :to="to" class="qcat" :style="{ '--c': category.tone }">
    <span class="qcat__fan" aria-hidden="true">
      <img v-for="p in posters" :key="p" :src="p" alt="" loading="lazy" referrerpolicy="no-referrer" />
    </span>
    <span class="qcat__body">
      <span class="qcat__ico"><v-icon :icon="category.icon" size="24" /></span>
      <span class="qcat__text">
        <strong>{{ en ? category.nameEn : category.name }}</strong>
        <small>{{ ready ? (en ? `${ready} quizzes ready` : `${ready} quiz hazır`) : en ? `${total} quizzes coming soon` : `${total} quiz çok yakında` }}</small>
      </span>
      <v-icon icon="mdi-arrow-right" size="20" class="qcat__go" />
    </span>
  </NuxtLink>
</template>

<style scoped>
/* Koyu yüzey iki temada da aynı: yazı afişlerin üstünde */
.qcat { position: relative; isolation: isolate; display: flex; align-items: flex-end; min-height: 13.5rem; overflow: hidden; border: 1px solid rgb(var(--c) / 0.35); border-radius: 1.2rem; background: radial-gradient(22rem 14rem at 75% 0%, rgb(var(--c) / 0.4), transparent 75%), color-mix(in srgb, #0c1122 var(--dk), #fff); color: color-mix(in oklab, #f8fafc var(--tn), #0f172a); text-decoration: none; transition: border-color 0.2s ease, transform 0.2s ease; }
.qcat:hover, .qcat:focus-visible { border-color: rgb(var(--c)); transform: translateY(-3px); }
.qcat__fan { position: absolute; inset: 0; z-index: -1; }
.qcat__fan img { position: absolute; top: 1.1rem; left: 50%; width: 7.4rem; aspect-ratio: 2 / 3; object-fit: cover; border-radius: 0.6rem; box-shadow: 0 10px 26px rgb(0 0 0 / calc(0.5 * var(--sh))); transform: translateX(-50%); transition: transform 0.35s ease; }
.qcat__fan img:nth-child(1) { z-index: 1; }
.qcat__fan img:nth-child(2) { transform: translate(-112%, 0.9rem) rotate(-8deg); }
.qcat__fan img:nth-child(3) { transform: translate(12%, 0.9rem) rotate(8deg); }
.qcat:hover .qcat__fan img:nth-child(1) { transform: translate(-50%, -0.4rem); }
.qcat:hover .qcat__fan img:nth-child(2) { transform: translate(-122%, 0.7rem) rotate(-12deg); }
.qcat:hover .qcat__fan img:nth-child(3) { transform: translate(22%, 0.7rem) rotate(12deg); }
.qcat__body { display: flex; align-items: center; gap: 0.8rem; width: 100%; padding: 4rem 1rem 1rem; background: linear-gradient(to top, rgb(6 9 19 / 0.97) 45%, rgb(6 9 19 / 0.7) 72%, transparent); }
.qcat__ico { display: grid; flex: none; place-items: center; width: 2.75rem; height: 2.75rem; border-radius: 0.8rem; background: rgb(var(--c)); color: #0b1020; }
.qcat__text { display: grid; flex: 1; min-width: 0; line-height: 1.3; }
.qcat__text strong { font-size: 1.05rem; font-weight: 800; }
.qcat__text small { color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a); font-size: 0.84rem; }
.qcat__go { color: rgb(var(--c)); transition: transform 0.2s ease; }
.qcat:hover .qcat__go { transform: translateX(3px); }
@media (max-width: 600px) {
  .qcat { min-height: 12rem; }
  .qcat__fan img { width: 5.4rem; top: 0.9rem; }
  .qcat__body { gap: 0.6rem; padding: 3.5rem 0.75rem 0.8rem; }
  .qcat__ico { width: 2.2rem; height: 2.2rem; }
  .qcat__text strong { font-size: 0.92rem; }
  .qcat__text small { font-size: 0.78rem; }
  .qcat__go { display: none; }
}
@media (prefers-reduced-motion: reduce) { .qcat, .qcat__fan img, .qcat__go { transition: none; } }
</style>
