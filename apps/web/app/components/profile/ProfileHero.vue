<script setup lang="ts">
/** Profil bannerı: platformların en çok oynanan oyunları çapraz panellerde, soldan sağa süreye göre. Sırası gelen panel genişler ve renklenir. */
import { hoursLong } from "~/utils/games/completion";
import { FRIEND_PLATFORMS } from "~/utils/social/friendStatus";
import type { PlayerShowcaseGame } from "~/utils/platforms/playerPlatform";

const props = defineProps<{ games: PlayerShowcaseGame[]; pending: boolean; fallback: string }>();

const STEP_MS = 4200;
const root = ref<HTMLElement | null>(null);
const active = ref(0);
const hovering = ref(false);
/** Dar ekranda 3 panel sığar */
const narrow = ref(false);
const broken = ref(new Set<string>());
const panels = computed(() => props.games.filter((g) => !broken.value.has(g.art)).slice(0, narrow.value ? 3 : 5));
watch(() => props.games, () => (active.value = 0));

let timer: ReturnType<typeof setInterval> | undefined;
let seen = true;
let io: IntersectionObserver | undefined;
let mq: MediaQueryList | undefined;
const onNarrow = () => (narrow.value = !!mq?.matches);
onMounted(() => {
  mq = window.matchMedia("(max-width: 680px)");
  onNarrow();
  mq.addEventListener("change", onNarrow);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  io = new IntersectionObserver(([e]) => (seen = !!e?.isIntersecting));
  if (root.value) io.observe(root.value);
  timer = setInterval(() => {
    if (seen && !hovering.value && !document.hidden && panels.value.length > 1) active.value = (active.value + 1) % panels.value.length;
  }, STEP_MS);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  io?.disconnect();
  mq?.removeEventListener("change", onNarrow);
});
function point(i: number) {
  hovering.value = true;
  active.value = i;
}
</script>

<template>
  <div ref="root" class="phr k-dark" @mouseleave="hovering = false">
    <div v-if="pending" class="phr__row" aria-hidden="true"><span v-for="n in 5" :key="n" class="phr__sk" :style="{ '--i': n }" /></div>
    <img v-else-if="!panels.length && fallback" class="phr__one" :src="fallback" alt="" />
    <ol v-else-if="panels.length" class="phr__row" :aria-label="tt('En çok oynadığı oyunlar')">
      <li v-for="(g, i) in panels" :key="g.art" :class="{ on: i === active % panels.length }" :style="{ '--i': i }" @mouseenter="point(i)" @click="active = i">
        <div class="phr__flat">
          <img :src="g.art" alt="" :class="{ cover: /\/co\w+\.\w+$/.test(g.art) }" referrerpolicy="no-referrer" @error="broken = new Set([...broken, g.art])" />
          <p>
            <b>{{ g.name }}</b>
            <span><v-icon :icon="FRIEND_PLATFORMS[g.platform].icon" size="17" :aria-label="FRIEND_PLATFORMS[g.platform].label" role="img" />{{ hoursLong(g.minutes / 60, isEnglish()) }}</span>
          </p>
        </div>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.phr { --sk: 14deg; position: relative; height: 21rem; overflow: hidden; background: linear-gradient(120deg, #0f3b30, color-mix(in srgb, #0a1526 var(--dk), #fff) 70%); }
.phr::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, rgb(8 12 20 / 0.3), transparent 25%, transparent 60%, rgb(8 12 20 / 0.72) 82%, #080c14); }
.phr__row { position: absolute; inset: 0 -3.2rem; display: flex; gap: 3px; margin: 0; padding: 0; list-style: none; }
.phr li { position: relative; flex: 1 1 0; min-width: 0; overflow: hidden; background: color-mix(in srgb, #0a0f18 var(--dk), #fff); cursor: pointer; transform: skewX(calc(var(--sk) * -1)); transition: flex-grow 0.8s cubic-bezier(0.22, 1, 0.36, 1); animation: phr-in 0.8s cubic-bezier(0.22, 1, 0.36, 1) backwards; animation-delay: calc(var(--i) * 90ms); }
.phr li.on { flex-grow: 3.2; }
/* Paneller sırayla yukarıdan ve aşağıdan kayar */
@keyframes phr-in { from { opacity: 0; transform: skewX(calc(var(--sk) * -1)) translateY(-100%); } }
.phr li:nth-child(even) { animation-name: phr-up; }
@keyframes phr-up { from { opacity: 0; transform: skewX(calc(var(--sk) * -1)) translateY(100%); } }
/* Panel eğik, içindeki görsel ve yazı düz */
.phr__flat { position: absolute; inset: 0 -3rem; transform: skewX(var(--sk)); }
.phr img { width: 100%; height: 100%; object-fit: cover; object-position: 50% 25%; }
.phr li img { filter: grayscale(0.75) brightness(0.5); transition: filter 0.8s ease; animation: phr-pan 16s ease-in-out infinite alternate; animation-delay: calc(var(--i) * -3s); }
.phr li.on img { filter: none; }
@keyframes phr-pan { from { transform: scale(1.04); } to { transform: scale(1.16) translateY(-2%); } }
/* Kapak görsellerinde logo çoğunlukla üstte */
.phr img.cover { object-position: 50% 72%; }
/* Ad, aktif panelin içinde; arkası karartılır ki görseldeki logoyla karışmasın */
.phr__flat::after { content: ""; position: absolute; inset: 30% 0 0; background: linear-gradient(0deg, rgb(8 12 20 / 0.92) 35%, transparent); opacity: 0; transition: opacity 0.5s ease; }
.phr li.on .phr__flat::after { opacity: 1; }
.phr p { position: absolute; z-index: 1; bottom: 7.5rem; left: 4rem; right: 4.4rem; display: grid; gap: 0.25rem; margin: 0; color: color-mix(in oklab, #fff var(--tn), #0f172a); opacity: 0; transform: translateY(0.5rem); transition: opacity 0.2s ease, transform 0.4s ease; }
.phr li:first-child p { left: 7.2rem; }
.phr li:last-child p { right: 7.4rem; }
.phr li.on p { opacity: 1; transform: none; transition: opacity 0.4s ease 0.4s, transform 0.4s ease 0.4s; }
.phr b { display: -webkit-box; overflow: hidden; font-size: 1.1rem; font-weight: 800; line-height: 1.2; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.phr p span { display: flex; align-items: center; gap: 0.4rem; color: color-mix(in oklab, #86f5c3 var(--ck), #07724f); font-size: 0.9rem; font-weight: 700; white-space: nowrap; }
.phr p .v-icon { color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.phr__one { position: absolute; inset: 0; }
.phr__sk { flex: 1; background: rgb(148 163 184 / 0.18); transform: skewX(calc(var(--sk) * -1)); animation: phr-sk 1s ease-in-out infinite alternate; animation-delay: calc(var(--i) * 130ms); }
@keyframes phr-sk { to { opacity: 0.35; } }
@media (min-width: 2400px) { :global(html.wide .phr) { height: 28rem; } }
@media (max-width: 680px) {
  .phr { --sk: 11deg; height: 15rem; }
  .phr__row { inset: 0 -2rem; }
  .phr li.on { flex-grow: 3.6; }
  .phr__flat { inset: 0 -1.8rem; }
  .phr p { bottom: 5.5rem; left: 2.5rem; right: 2.7rem; }
  .phr li:first-child p { left: 4.4rem; }
  .phr li:last-child p { right: 4.6rem; }
  .phr b { font-size: 0.95rem; }
  .phr p span { font-size: 0.82rem; }
}
@media (prefers-reduced-motion: reduce) { .phr li, .phr li img, .phr__sk { animation: none; } .phr li, .phr p, .phr li.on p { transition: none; } }
</style>
