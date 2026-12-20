<script setup lang="ts">
/**
 * Giriş / kayıt ekranı sahnesi: örnek panel, hesaplar bağlandıkça doluyor.
 * Adım 0 = boş panel, 1–4 = platformlar sırayla bağlanır, 5 = arkadaş bildirimi; sonra başa döner.
 * Sayılar temsilîdir. Hareket azaltma açıksa dolu hâli sabit durur.
 */
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const { tx, locale } = useAppLocale();

const PLATFORMS = [
  { icon: "mdi-steam", name: "Steam", y: 34, x: 37 },
  { icon: "mdi-sony-playstation", name: "PlayStation", y: 112, x: 119 },
  { icon: "mdi-microsoft-xbox", name: "Xbox", y: 190, x: 201 },
  { icon: EPIC_GAMES_ICON, name: "Epic", y: 268, x: 283 },
];
const MEDALS = [
  { id: "platform_hopper", t: 2 },
  { id: "marathoner", t: 3 },
  { id: "achiever", t: 1 },
  { id: "platinum_hunter", t: 4 },
];
/** Adım başına panel değerleri (kümülatif) */
const FRAMES = [
  { value: 0, hours: 0, ach: 0, rank: 0 },
  { value: 48200, hours: 720, ach: 980, rank: 64 },
  { value: 76900, hours: 1180, ach: 2140, rank: 31 },
  { value: 88400, hours: 1390, ach: 2760, rank: 18 },
  { value: 124500, hours: 1640, ach: 3120, rank: 9 },
];
const LAST = 5;

const step = ref(0);
const shown = reactive({ value: 0, hours: 0, ach: 0, rank: 0 });
const root = ref<HTMLElement | null>(null);

const status = computed(() => {
  if (step.value === 0) return tx("auth.scene.start");
  if (step.value >= 4) return tx("auth.scene.ready");
  return `${PLATFORMS[step.value - 1]!.name} ${tx("auth.scene.connected")}`;
});
const nf = (n: number) => Math.round(n).toLocaleString(locale.value === "en" ? "en-US" : "tr-TR");

let timer: ReturnType<typeof setTimeout> | null = null;
let raf = 0;
let io: IntersectionObserver | null = null;
let inView = true;

function tweenTo(i: number, ms: number) {
  cancelAnimationFrame(raf);
  const from = { ...shown };
  const to = FRAMES[Math.min(i, FRAMES.length - 1)]!;
  // İlk sıralama sayarak değil doğrudan gelir (0. sıra görünmesin)
  if (!from.rank || !to.rank) from.rank = to.rank;
  if (!ms) {
    Object.assign(shown, to);
    return;
  }
  const t0 = performance.now();
  const tick = (now: number) => {
    const p = Math.min(1, Math.max(0, (now - t0) / ms));
    const e = 1 - Math.pow(1 - p, 3);
    for (const k of ["value", "hours", "ach", "rank"] as const)
      shown[k] = from[k] + (to[k] - from[k]) * e;
    if (p < 1) raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}

function go(next: number) {
  step.value = next;
  if (next === 0) tweenTo(0, 0);
  else if (next <= 4) {
    // Işık panele varınca sayılar artsın
    timer = setTimeout(() => {
      tweenTo(next, 900);
      schedule(next, 1350);
    }, 550);
    return;
  }
  schedule(next, next === LAST ? 5200 : 900);
}
function schedule(cur: number, ms: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => go(cur >= LAST ? 0 : cur + 1), ms);
}
function stop() {
  if (timer) clearTimeout(timer);
  timer = null;
  cancelAnimationFrame(raf);
}
function sync() {
  stop();
  if (inView && !document.hidden) {
    tweenTo(step.value, 0);
    schedule(step.value, 700);
  }
}

onMounted(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    step.value = LAST;
    tweenTo(LAST, 0);
    return;
  }
  io = new IntersectionObserver(([e]) => {
    inView = !!e?.isIntersecting;
    sync();
  });
  if (root.value) io.observe(root.value);
  document.addEventListener("visibilitychange", sync);
});
onBeforeUnmount(() => {
  stop();
  io?.disconnect();
  document.removeEventListener("visibilitychange", sync);
});
</script>

<template>
  <div ref="root" class="aps" role="img" :aria-label="tx('auth.scene.alt')">
    <ul class="aps__nodes">
      <li
        v-for="(p, i) in PLATFORMS"
        :key="p.name"
        class="aps__node"
        :class="{ 'aps__node--on': step > i, 'aps__node--now': step === i + 1 }"
      >
        <v-icon :icon="p.icon" size="22" />
        <span>{{ p.name }}</span>
        <v-icon icon="mdi-check-circle" size="16" class="aps__check" />
      </li>
    </ul>

    <!-- Geniş: soldan sağa · Dar: yukarıdan aşağı -->
    <svg class="aps__wires aps__wires--h" viewBox="0 0 84 302" width="84" height="302">
      <g v-for="(p, i) in PLATFORMS" :key="p.name" :class="{ on: step > i }">
        <path class="aps__wire" :d="`M0 ${p.y} C48 ${p.y} 36 151 84 151`" />
        <path v-if="step === i + 1" class="aps__pulse" pathLength="100" :d="`M0 ${p.y} C48 ${p.y} 36 151 84 151`" />
      </g>
    </svg>
    <svg class="aps__wires aps__wires--v" viewBox="0 0 320 46">
      <g v-for="(p, i) in PLATFORMS" :key="p.name" :class="{ on: step > i }">
        <path class="aps__wire" :d="`M${p.x} 0 C${p.x} 28 160 18 160 46`" />
        <path v-if="step === i + 1" class="aps__pulse" pathLength="100" :d="`M${p.x} 0 C${p.x} 28 160 18 160 46`" />
      </g>
    </svg>

    <div class="aps__panel" :class="{ 'aps__panel--full': step >= 4 }">
      <div class="aps__head">
        <span class="aps__status">
          <Transition name="aps-swap" mode="out-in">
            <span :key="status">{{ status }}</span>
          </Transition>
        </span>
      </div>

      <div class="aps__value">
        <span>{{ tx("auth.scene.value") }}</span>
        <strong>₺{{ nf(shown.value) }}</strong>
      </div>

      <dl class="aps__stats">
        <div>
          <dt>{{ tx("auth.scene.hours") }}</dt>
          <dd>{{ nf(shown.hours) }}</dd>
        </div>
        <div>
          <dt>{{ tx("auth.scene.ach") }}</dt>
          <dd>{{ nf(shown.ach) }}</dd>
        </div>
        <div>
          <dt>{{ tx("auth.scene.rank") }}</dt>
          <dd class="aps__rank">{{ shown.rank ? `#${nf(shown.rank)}` : "—" }}</dd>
        </div>
      </dl>

      <div class="aps__foot">
        <div class="aps__badges" :class="{ 'aps__badges--away': step === LAST }">
          <span>{{ tx("auth.scene.badges") }}</span>
          <span
            v-for="(m, i) in MEDALS"
            :key="m.id"
            class="aps__medal"
            :class="{ 'aps__medal--on': step > i }"
          >
            <BadgeMedal :id="m.id" :t="m.t" :size="32" :title="false" :locked="step <= i" />
          </span>
        </div>
        <Transition name="aps-toast">
          <div v-if="step === LAST" class="aps__toast">
            <span class="aps__live" />
            <span>
              <b>{{ tx("auth.scene.friend") }}</b>
              {{ tx("auth.scene.playing") }}
            </span>
          </div>
        </Transition>
      </div>
    </div>
  </div>
</template>

<style scoped>
.aps {
  display: grid;
  grid-template-columns: 9.6rem 84px minmax(0, 1fr);
  align-items: center;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.aps__nodes {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.aps__node {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  height: 68px;
  padding: 0 0.85rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgb(2 6 23 / 0.7) var(--dk), rgb(255 255 255 / 0.7));
  color: color-mix(in oklab, rgb(203 213 225 / 0.75) var(--tn), rgb(11 18 32 / 0.95));
  font-size: 0.84rem;
  font-weight: 750;
  transition: color 0.4s ease, border-color 0.4s ease, background-color 0.4s ease, transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.aps__node--on {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgb(6 40 32 / 0.8) var(--dk), rgb(255 255 255 / 0.8));
}
.aps__node--now {
  transform: translateX(6px);
}
.aps__check {
  position: absolute;
  top: -5px;
  right: -5px;
  border-radius: 50%;
  background: color-mix(in srgb, #04130d var(--dk), #fff);
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
  transform: scale(0);
  transition: transform 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2);
}
.aps__node--on .aps__check {
  transform: scale(1);
}

.aps__wires {
  display: block;
  overflow: visible;
  fill: none;
}
.aps__wires--v {
  display: none;
}
.aps__wire {
  stroke: color-mix(in oklab, rgb(148 163 184 / 0.35) var(--tk), rgb(11 18 32 / 0.55));
  stroke-width: 1.5;
  stroke-dasharray: 4 5;
  transition: stroke 0.5s ease;
}
.on .aps__wire {
  stroke: color-mix(in oklab, rgb(52 211 153 / 0.75) var(--gk), color-mix(in srgb, var(--gt) 95%, transparent));
  animation: aps-flow 1.1s linear infinite;
}
.aps__pulse {
  stroke: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  stroke-width: 4;
  stroke-linecap: round;
  stroke-dasharray: 16 200;
  stroke-dashoffset: 16;
  filter: drop-shadow(0 0 5px #34d399);
  animation: aps-pulse 0.75s cubic-bezier(0.5, 0, 0.5, 1) forwards;
}
@keyframes aps-flow {
  to { stroke-dashoffset: -9; }
}
@keyframes aps-pulse {
  to { stroke-dashoffset: -102; }
}

.aps__panel {
  min-width: 0;
  padding: 1rem 1.15rem 1.1rem;
  border-radius: 1.2rem;
  border: 1px solid rgb(var(--ink) / 0.14);
  background: color-mix(in srgb, rgb(2 6 23 / 0.82) var(--dk), rgb(255 255 255 / 0.82));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  transition: border-color 0.6s ease, box-shadow 0.6s ease;
}
.aps__panel--full {
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.5) var(--gk), rgb(37 99 235 / 0.5));
  box-shadow: 0 18px 50px color-mix(in srgb, rgb(16 185 129 / 0.18) var(--gk), rgb(37 99 235 / 0.18));
}
.aps__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 1.4rem;
}
.aps__status {
  font-size: 0.86rem;
  font-weight: 750;
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.aps__status > span {
  display: inline-block;
}
.aps__value {
  margin-top: 0.7rem;
}
.aps__value span {
  display: block;
  font-size: 0.8rem;
  color: color-mix(in oklab, rgb(203 213 225 / 0.9) var(--tn), rgb(11 18 32 / 1));
}
.aps__value strong {
  display: block;
  font-size: clamp(2rem, 3.4vw, 2.7rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}
.aps__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0.8rem 0 0;
  padding: 0.75rem 0;
  border-block: 1px solid rgb(var(--ink) / 0.1);
}
.aps__stats dt {
  font-size: 0.74rem;
  color: color-mix(in oklab, rgb(203 213 225 / 0.85) var(--tn), rgb(11 18 32 / 1));
}
.aps__stats dd {
  margin: 0.1rem 0 0;
  font-size: 1.12rem;
  font-weight: 850;
  font-variant-numeric: tabular-nums;
}
.aps__rank {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.aps__foot {
  position: relative;
  height: 2.6rem;
  margin-top: 0.85rem;
}
.aps__badges {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  height: 100%;
  transition: opacity 0.35s ease, transform 0.35s ease;
}
.aps__badges > span:first-child {
  margin-right: auto;
  font-size: 0.8rem;
  color: color-mix(in oklab, rgb(203 213 225 / 0.9) var(--tn), rgb(11 18 32 / 1));
}
.aps__badges--away {
  opacity: 0;
  transform: translateY(-8px);
}
.aps__medal {
  display: inline-flex;
  opacity: 0.45;
  transform: scale(0.82);
}
.aps__medal--on {
  opacity: 1;
  transform: none;
  transition: opacity 0.2s ease 0.75s, transform 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.4) 0.75s;
}
.aps__toast {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0 0.85rem;
  border-radius: 0.8rem;
  background: color-mix(in srgb, rgb(16 185 129 / 0.16) var(--gk), rgb(37 99 235 / 0.16));
  font-size: 0.84rem;
  line-height: 1.3;
}
.aps__live {
  flex: none;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: #34d399;
  animation: aps-live 1.6s ease-out infinite;
}
@keyframes aps-live {
  from { box-shadow: 0 0 0 0 rgb(52 211 153 / 0.6); }
  to { box-shadow: 0 0 0 10px rgb(52 211 153 / 0); }
}
.aps-toast-enter-active { transition: opacity 0.35s ease 0.2s, transform 0.45s cubic-bezier(0.2, 0.8, 0.2, 1) 0.2s; }
.aps-toast-leave-active { transition: opacity 0.2s ease; }
.aps-toast-enter-from { opacity: 0; transform: translateY(10px); }
.aps-toast-leave-to { opacity: 0; }
.aps-swap-enter-active,
.aps-swap-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.aps-swap-enter-from { opacity: 0; transform: translateY(5px); }
.aps-swap-leave-to { opacity: 0; transform: translateY(-5px); }

@media (max-width: 640px), (min-width: 1024px) and (max-width: 1180px) {
  .aps {
    grid-template-columns: minmax(0, 1fr);
  }
  .aps__nodes {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.5rem;
  }
  .aps__node {
    flex-direction: column;
    justify-content: center;
    gap: 0.3rem;
    height: 62px;
    padding: 0 0.2rem;
    font-size: 0.68rem;
    white-space: nowrap;
  }
  .aps__node--now {
    transform: translateY(4px);
  }
  .aps__wires--h {
    display: none;
  }
  .aps__wires--v {
    display: block;
    width: 100%;
    height: auto;
  }
}
@media (prefers-reduced-motion: reduce) {
  .aps *,
  .aps {
    animation: none !important;
    transition: none !important;
  }
}
</style>
