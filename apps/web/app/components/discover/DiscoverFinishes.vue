<script setup lang="ts">
/**
 * Keşfet "Bitiş çizgisi": puanı en yüksek (başarım × tazelik) oyun büyük kart, kalanlar puana göre.
 * Kart fareyi izleyip eğilir; üstünde beklenince ya da oynat düğmesine basılınca önizleme açılır.
 */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import DiscoverFinishPreview from "~/components/discover/DiscoverFinishPreview.vue";
import { finishPct, igdbSize, type FinishCard } from "~/utils/social/finishProgress";
import { FRIEND_PLATFORMS } from "~/utils/social/friendStatus";

const props = defineProps<{ items: FinishCard[] }>();
/** Bu kadar beklenince önizleme açılır; düğmenin halkası aynı sürede dolar */
const HOLD_MS = 900;

/** Büyük kart 4 göz kaplar: 3 sütunda boşluk kalmaması için sayı 3'ün katı */
const cards = computed(() => {
  const n = props.items.length;
  return (n > 3 ? props.items.slice(0, n - (n % 3)) : props.items).map((c) => ({ ...c, pct: c.progress ? finishPct(c.progress) : null }));
});
type Card = (typeof cards.value)[number];
const broken = ref(new Set<string>());
const onBroken = (id: string) => (broken.value = new Set([...broken.value, id]));
const pctText = (n: number) => (isEnglish() ? `${n}%` : `%${n}`);
const word = (c: Card) => (c.progress?.platform === "psn" ? tt("kupa") : tt("başarım"));

/* Animasyon bölüm görününce başlar; büyük kartta sahneler değişir, yüzde sayarak yükselir */
const root = ref<HTMLElement | null>(null);
const seen = ref(false);
const onScreen = ref(false);
const still = ref(false);
const scenes = computed(() => {
  const c = cards.value[0];
  return c ? [...new Set([c.art, ...c.shots.slice(0, 3)])].filter((u): u is string => !!u) : [];
});
const scene = ref(0);
/** Sıradaki sahneler bölüm görünmeden indirilmez */
const loaded = computed(() => scenes.value.slice(0, seen.value && !still.value ? scenes.value.length : 1));
const counted = ref(0);
function countUp(to: number) {
  if (still.value) return void (counted.value = to);
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 1500);
    counted.value = Math.round(to * (1 - (1 - k) ** 3));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
watch([seen, () => cards.value[0]?.pct], ([on, pct]) => on && pct != null && countUp(pct));

let watcher: IntersectionObserver | undefined;
let sceneTimer: ReturnType<typeof setInterval> | undefined;
onMounted(() => {
  still.value = matchMedia("(prefers-reduced-motion: reduce)").matches;
  watcher = new IntersectionObserver(([e]) => {
    onScreen.value = !!e?.isIntersecting;
    if (onScreen.value) seen.value = true;
  }, { threshold: 0.12 });
  if (root.value) watcher.observe(root.value);
  sceneTimer = setInterval(() => {
    if (onScreen.value && !still.value && !document.hidden && !preview.value && scenes.value.length > 1) scene.value = (scene.value + 1) % scenes.value.length;
  }, 5200);
});
onBeforeUnmount(() => {
  watcher?.disconnect();
  clearInterval(sceneTimer);
  clearTimeout(holdTimer);
});

/* Önizleme */
const preview = ref<{ card: Card; from: HTMLElement; pinned: boolean } | null>(null);
const holding = ref("");
let holdTimer: ReturnType<typeof setTimeout> | undefined;
const hasMore = (c: Card) => !!(c.video || c.shots.length);
function enter(c: Card, e: PointerEvent) {
  if (e.pointerType !== "mouse" || !hasMore(c) || preview.value) return;
  const from = e.currentTarget as HTMLElement;
  holding.value = c.id;
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    if (holding.value === c.id && !preview.value) preview.value = { card: c, from, pinned: false };
    holding.value = "";
  }, HOLD_MS);
}
function leave(e: PointerEvent) {
  clearTimeout(holdTimer);
  holding.value = "";
  const el = e.currentTarget as HTMLElement;
  for (const v of ["--rx", "--ry"]) el.style.setProperty(v, "0deg");
}
function open(c: Card, e: MouseEvent) {
  clearTimeout(holdTimer);
  holding.value = "";
  preview.value = { card: c, from: (e.currentTarget as HTMLElement).closest<HTMLElement>(".dfin__card")!, pinned: true };
}
function tilt(e: PointerEvent) {
  if (e.pointerType !== "mouse" || still.value) return;
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const max = el.classList.contains("dfin__card--top") ? 4 : 8;
  el.style.setProperty("--ry", `${((x - 0.5) * max).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${((0.5 - y) * max).toFixed(2)}deg`);
  el.style.setProperty("--gx", `${(x * 100).toFixed(1)}%`);
  el.style.setProperty("--gy", `${(y * 100).toFixed(1)}%`);
}
</script>

<template>
  <div ref="root" class="dfin" :class="{ 'dfin--on': seen, 'dfin--few': cards.length < 3 }" :style="{ '--hold': `${HOLD_MS}ms` }">
    <article
      v-for="(c, i) in cards"
      :key="c.id"
      class="dfin__card"
      :class="{ 'dfin__card--top': i === 0, 'dfin__card--full': c.pct === 100, 'dfin__card--hold': holding === c.id }"
      :style="{ '--i': i, '--p': c.pct ?? 0 }"
      @pointerenter="enter(c, $event)"
      @pointermove="tilt"
      @pointerleave="leave"
    >
      <div class="dfin__in">
        <div class="dfin__media" aria-hidden="true">
          <template v-if="i === 0 && scenes.length && !broken.has(c.id)">
            <img v-for="(s, n) in loaded" :key="s" :src="igdbSize(s, '1080p')" alt="" :class="{ on: n === scene }" decoding="async" referrerpolicy="no-referrer" @error="n === 0 && onBroken(c.id)" />
          </template>
          <img v-else-if="c.art && !broken.has(c.id)" class="on" :src="igdbSize(c.art, '720p')" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" @error="onBroken(c.id)" />
          <span v-else class="dfin__ph"><v-icon icon="mdi-gamepad-variant-outline" /></span>
        </div>
        <span class="dfin__veil" aria-hidden="true" />

        <span v-if="c.pct !== null && i === 0" class="dfin__ring" aria-hidden="true">
          <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" /><circle cx="50" cy="50" r="44" pathLength="100" /></svg>
          <b>{{ pctText(counted) }}</b>
        </span>
        <span v-else-if="c.pct !== null" class="dfin__pct" aria-hidden="true">{{ pctText(c.pct) }}</span>

        <div class="dfin__body">
          <NuxtLink :to="`/oyuncu/${c.uid}`" class="dfin__who">
            <DiscoverAvatar :src="c.photo" :name="c.player" class="dfin__av" />
            <strong>{{ c.player }}</strong>
          </NuxtLink>
          <h3>{{ c.game }}</h3>
          <p v-if="c.progress">
            <v-icon :icon="FRIEND_PLATFORMS[c.progress.platform].icon" size="16" aria-hidden="true" />
            <span class="sr-only">{{ FRIEND_PLATFORMS[c.progress.platform].label }}, {{ pctText(c.pct!) }}.</span>
            {{ c.progress.got }}/{{ c.progress.total }} {{ word(c) }}<template v-if="c.pct === 100">{{ tt(", hepsi tamam") }}</template>
          </p>
          <p v-else>{{ tt("Bu oyunu bitirdi") }}</p>
        </div>
        <i v-if="c.pct !== null && i > 0" class="dfin__bar" aria-hidden="true"><u /></i>
        <button v-if="hasMore(c)" type="button" class="dfin__play" :aria-label="tt(`{0} için önizlemeyi aç`, [c.game])" @click="open(c, $event)">
          <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" pathLength="100" /></svg>
          <v-icon icon="mdi-play" size="24" />
        </button>
        <span class="dfin__glare" aria-hidden="true" />
      </div>
    </article>

    <DiscoverFinishPreview v-if="preview" :key="preview.card.id" :card="preview.card" :from="preview.from" :pinned="preview.pinned" @close="preview = null" />
  </div>
</template>

<style scoped>
.dfin { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: 13rem; gap: 0.9rem; }
.dfin--few { grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); }
.dfin__card { --c: #fbbf24; position: relative; min-width: 0; perspective: 900px; opacity: 0; transform: translateY(34px) scale(0.94); transition: opacity 0.7s ease, transform 0.9s cubic-bezier(0.16, 1, 0.3, 1); transition-delay: calc(var(--i) * 80ms); }
.dfin--on .dfin__card { opacity: 1; transform: none; }
.dfin__card--full { --c: #6ee7b7; }
.dfin__card--top { grid-column: span 2; grid-row: span 2; }
.dfin--few .dfin__card--top { grid-column: auto; grid-row: auto; }
.dfin__in { position: relative; display: flex; align-items: flex-end; height: 100%; overflow: hidden; isolation: isolate; border: 1px solid color-mix(in srgb, var(--c) 26%, transparent); border-radius: 1.25rem; background: #0a1018; color: #fff; transform: rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)); transition: transform 0.35s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.25s ease, box-shadow 0.35s ease; }
.dfin__card--top .dfin__in { border-color: color-mix(in srgb, var(--c) 55%, transparent); }
.dfin__card:hover { z-index: 2; }
.dfin__card:hover .dfin__in { border-color: var(--c); box-shadow: 0 18px 44px -18px color-mix(in srgb, var(--c) 55%, transparent); }

.dfin__media { position: absolute; inset: 0; z-index: -2; }
.dfin__media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; opacity: 0; transform: scale(1.02); transition: opacity 1.4s ease, transform 0.9s cubic-bezier(0.16, 1, 0.3, 1); }
.dfin__media img.on { opacity: 1; }
.dfin__card:hover .dfin__media img { transform: scale(1.08); }
.dfin__card--top .dfin__media img { transition: opacity 1.4s ease, transform 7s linear; }
.dfin--on .dfin__card--top .dfin__media img.on { transform: scale(1.1); }
.dfin__ph { position: absolute; inset: 0; display: grid; place-items: center; background: linear-gradient(135deg, color-mix(in srgb, var(--c) 28%, #0a1018), #0a1018 70%); color: color-mix(in srgb, var(--c) 45%, transparent); font-size: 3.5rem; }
.dfin__veil { position: absolute; inset: 0; z-index: -1; background: linear-gradient(180deg, rgb(4 7 13 / 0.1) 0%, rgb(4 7 13 / 0.22) 42%, rgb(4 7 13 / 0.94) 100%); }
.dfin__glare { position: absolute; inset: 0; background: radial-gradient(24rem circle at var(--gx, 50%) var(--gy, 0%), rgb(255 255 255 / 0.16), transparent 60%); opacity: 0; transition: opacity 0.3s ease; pointer-events: none; }
.dfin__card:hover .dfin__glare { opacity: 1; }
.dfin__card--full .dfin__in::after { content: ""; position: absolute; inset: 0; background: linear-gradient(105deg, transparent 40%, rgb(255 255 255 / 0.18) 50%, transparent 60%); transform: translateX(-110%); pointer-events: none; }
.dfin--on .dfin__card--full .dfin__in::after { animation: dfin-shine 1.4s ease calc(1.2s + var(--i) * 80ms) 1 both; }
@keyframes dfin-shine { to { transform: translateX(110%); } }

.dfin__body { display: grid; justify-items: start; gap: 0.25rem; width: 100%; min-width: 0; padding: 0.95rem 4.2rem 1.05rem 1rem; text-shadow: 0 1px 8px rgb(0 0 0 / 0.7); }
.dfin__who { display: inline-flex; align-items: center; gap: 0.5rem; max-width: 100%; border-radius: 99px; color: inherit; font-size: 0.86rem; text-decoration: none; }
.dfin__who strong { overflow: hidden; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.dfin__who:hover strong { text-decoration: underline; text-underline-offset: 3px; }
.dfin__av { flex: none; width: 1.75rem; height: 1.75rem; border-radius: 50%; font-size: 0.8rem; }
.dfin h3 { display: -webkit-box; overflow: hidden; margin: 0; color: #fff; font-size: 1.08rem; font-weight: 850; letter-spacing: -0.02em; line-height: 1.2; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.dfin__body p { margin: 0; color: #cbd5e1; font-size: 0.82rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.dfin__pct { position: absolute; top: 0.75rem; right: 0.75rem; padding: 0.22rem 0.65rem; border: 1px solid color-mix(in srgb, var(--c) 50%, transparent); border-radius: 99px; background: rgb(4 7 13 / 0.76); color: var(--c); font-size: 1rem; font-weight: 850; font-variant-numeric: tabular-nums; }
.dfin__bar { position: absolute; inset: auto 0 0; height: 4px; background: rgb(255 255 255 / 0.14); }
.dfin__bar u { display: block; width: calc(var(--p) * 1%); height: 100%; background: var(--c); transform: scaleX(0); transform-origin: 0 50%; transition: transform 1.2s cubic-bezier(0.16, 1, 0.3, 1) calc(0.35s + var(--i) * 80ms); }
.dfin--on .dfin__bar u { transform: none; }

.dfin__play { position: absolute; right: 0.85rem; bottom: 0.95rem; z-index: 1; display: grid; place-items: center; width: 2.9rem; height: 2.9rem; border-radius: 50%; background: rgb(4 7 13 / 0.72); color: #fff; transition: background 0.2s ease, color 0.2s ease; }
.dfin__play:hover { background: #fff; color: #071019; }
.dfin__play svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.dfin__play circle { fill: none; stroke: var(--c); stroke-width: 3; stroke-dasharray: 0 100; }
.dfin__card--hold .dfin__play circle { stroke-dasharray: 100 100; transition: stroke-dasharray var(--hold) linear; }
.dfin__who:focus-visible, .dfin__play:focus-visible { outline: 3px solid var(--c); outline-offset: 3px; }

.dfin__card--top .dfin__body { gap: 0.4rem; padding: 1.5rem 5.5rem 1.5rem 1.6rem; }
.dfin__card--top .dfin__who { font-size: 1rem; }
.dfin__card--top .dfin__av { width: 2.4rem; height: 2.4rem; }
.dfin__card--top h3 { font-size: clamp(1.5rem, 2.8vw, 2.4rem); line-height: 1.1; }
.dfin__card--top .dfin__body p { font-size: 0.98rem; }
.dfin__card--top .dfin__play { right: 1.4rem; bottom: 1.4rem; width: 3.4rem; height: 3.4rem; }
.dfin__ring { position: absolute; top: 1.2rem; right: 1.2rem; display: grid; place-items: center; width: 6.6rem; height: 6.6rem; border-radius: 50%; background: rgb(4 7 13 / 0.76); color: #fff; }
.dfin__ring svg { position: absolute; inset: 0; transform: rotate(-90deg); }
.dfin__ring circle { fill: none; stroke: rgb(255 255 255 / 0.14); stroke-width: 7; }
.dfin__ring circle + circle { stroke: var(--c); stroke-linecap: round; stroke-dasharray: 0 100; transition: stroke-dasharray 1.6s cubic-bezier(0.16, 1, 0.3, 1) 0.2s; }
.dfin--on .dfin__ring circle + circle { stroke-dasharray: var(--p) 100; }
.dfin__ring b { font-size: 1.6rem; font-weight: 850; font-variant-numeric: tabular-nums; letter-spacing: -0.03em; }

@media (max-width: 980px) {
  .dfin { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 13rem; }
  .dfin__card--top { grid-row: span 2; }
  .dfin:not(.dfin--few) .dfin__card:last-child:nth-child(even) { grid-column: span 2; }
}
@media (max-width: 560px) {
  .dfin { grid-template-columns: minmax(0, 1fr); grid-auto-rows: 12rem; }
  .dfin .dfin__card, .dfin:not(.dfin--few) .dfin__card:last-child:nth-child(even) { grid-column: auto; }
  .dfin .dfin__card--top { grid-row: span 2; }
  .dfin__card--top .dfin__body { padding: 1.1rem 4.6rem 1.1rem 1.1rem; }
  .dfin__card--top .dfin__play { right: 0.9rem; bottom: 1rem; width: 3rem; height: 3rem; }
  .dfin__ring { top: 0.9rem; right: 0.9rem; width: 5.4rem; height: 5.4rem; }
  .dfin__ring b { font-size: 1.3rem; }
}
@media (prefers-reduced-motion: reduce) {
  .dfin__card, .dfin__in, .dfin__media img, .dfin__card--top .dfin__media img, .dfin__bar u, .dfin__ring circle + circle, .dfin__card--hold .dfin__play circle { transition: none; }
  .dfin__card:hover .dfin__media img, .dfin--on .dfin__card--top .dfin__media img.on { transform: none; }
  .dfin--on .dfin__card--full .dfin__in::after { animation: none; }
}
</style>
