<script setup lang="ts">
/** Boş oynama planı: oyuncunun kapakları takvim çizgisinin üstünde süzülür, "Plan oluştur" pop-up'ı açar. */
import { useAppLocale } from "~/composables/ui/useAppLocale";

const props = defineProps<{ covers: string[] }>();
defineEmits<{ create: [] }>();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const broken = reactive(new Set<string>());
/** Her zaman üç kart; kapak yoksa ikon */
const cards = computed(() => {
  const ok = props.covers.filter((c) => !broken.has(c)).slice(0, 3);
  return [0, 1, 2].map((i) => ok[i] ?? null);
});
</script>

<template>
  <div class="pe">
    <div class="pe__art" aria-hidden="true">
      <span v-for="(c, i) in cards" :key="i" class="pe__card" :data-i="i">
        <img v-if="c" :src="c" alt="" @error="broken.add(c)" />
        <v-icon v-else icon="mdi-gamepad-variant-outline" size="26" />
      </span>
      <div class="pe__line"><i /><b v-for="n in 3" :key="n" :data-n="n" /><v-icon icon="mdi-flag-checkered" size="20" /></div>
    </div>
    <h3>{{ L("Sıradaki oyunun ne zaman biter?", "When will you finish your next game?") }}</h3>
    <p>{{ L("Oyunlarını seç, tempona göre takvime dizelim. Hangisini hangi gün bitireceğini gör.", "Pick your games and we'll lay them out at your pace, with a finish date for each.") }}</p>
    <button type="button" class="pe__btn" @click="$emit('create')"><v-icon icon="mdi-calendar-clock" size="20" />{{ L("Plan oluştur", "Create plan") }}</button>
  </div>
</template>

<style scoped>
.pe { display: grid; justify-items: center; gap: 0.6rem; padding: 1.6rem 1rem 1.9rem; text-align: center; }
.pe__art { position: relative; width: min(100%, 22rem); height: 11.5rem; margin-bottom: 0.5rem; }
.pe__card { position: absolute; top: 0.8rem; left: 50%; display: grid; place-items: center; width: 5.4rem; height: 7.3rem; margin-left: -2.7rem; overflow: hidden; border-radius: 0.8rem; color: #69f0ae; background: color-mix(in srgb, #162033 var(--dk), #e2e8f0); border: 1px solid rgb(148 163 184 / 0.3); box-shadow: 0 14px 30px rgb(0 0 0 / 0.35); animation: pe-float 4.5s ease-in-out infinite; }
.pe__card img { width: 100%; height: 100%; object-fit: cover; }
.pe__card[data-i="0"] { z-index: 2; --x: 0rem; --r: 0deg; }
.pe__card[data-i="1"] { --x: -6rem; --r: -9deg; animation-delay: -1.5s; }
.pe__card[data-i="2"] { --x: 6rem; --r: 9deg; animation-delay: -3s; }
@keyframes pe-float {
  0%, 100% { transform: translate(var(--x), 0) rotate(var(--r)); }
  50% { transform: translate(var(--x), -0.5rem) rotate(var(--r)); }
}
.pe__line { position: absolute; right: 0.5rem; bottom: 0.6rem; left: 0.5rem; height: 4px; border-radius: 999px; background: rgb(148 163 184 / 0.22); }
.pe__line i:not(.v-icon) { position: absolute; inset: 0; border-radius: inherit; background: linear-gradient(90deg, #69f0ae, #66c0f4); transform-origin: left; animation: pe-fill 4.5s ease-in-out infinite; }
.pe__line b { position: absolute; top: 50%; width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 50%; background: #69f0ae; box-shadow: 0 0 12px rgb(105 240 174 / 0.6); }
.pe__line b[data-n="1"] { left: 14%; }
.pe__line b[data-n="2"] { left: 50%; }
.pe__line b[data-n="3"] { left: 80%; }
.pe__line .v-icon { position: absolute; right: -0.3rem; bottom: 0.45rem; color: color-mix(in srgb, #69f0ae var(--gk), #059669); }
@keyframes pe-fill {
  0% { transform: scaleX(0); opacity: 1; }
  75% { transform: scaleX(1); opacity: 1; }
  100% { transform: scaleX(1); opacity: 0; }
}
.pe h3 { margin: 0; font-size: 1.15rem; font-weight: 850; }
.pe p { max-width: 30rem; margin: 0; font-size: 0.88rem; line-height: 1.55; opacity: 0.75; }
.pe__btn { display: inline-flex; align-items: center; gap: 0.5rem; margin-top: 0.6rem; padding: 0.8rem 1.5rem; border-radius: 999px; font-size: 0.95rem; font-weight: 850; color: #06281a; background: #69f0ae; box-shadow: 0 8px 24px rgb(105 240 174 / 0.25); cursor: pointer; transition: transform 0.2s, box-shadow 0.2s; }
.pe__btn:hover { transform: translateY(-2px); box-shadow: 0 12px 30px rgb(105 240 174 / 0.4); }
.pe__btn:focus-visible { outline: 2px solid #66c0f4; outline-offset: 3px; }
@media (max-width: 520px) {
  .pe { padding: 1rem 0 1.4rem; }
  .pe__card[data-i="1"] { --x: -5rem; }
  .pe__card[data-i="2"] { --x: 5rem; }
}
@media (prefers-reduced-motion: reduce) {
  .pe__card, .pe__line i:not(.v-icon) { animation: none; }
  .pe__card { transform: translateX(var(--x)) rotate(var(--r)); }
}
</style>
