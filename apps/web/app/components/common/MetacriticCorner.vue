<script setup lang="ts">
/** Kapağın sağ üst köşesine yapışık, çapraz kesimli Metacritic puanı; 90 ve üstünde kenarından kor tozları yükselir, 95 ve üstünde kızıl ve daha yoğundur. */
const props = defineProps<{ value: number; tier: "high" | "mid" | "low" }>();
const hot = computed(() => props.value >= 90);
const blaze = computed(() => props.value >= 95);
const embers = computed(() => (blaze.value ? EMBERS : EMBERS.slice(0, 8)));

/** x, y: başlangıç (%), s: boyut (px), d: süre, w: gecikme (sn), dx, dy: savrulma (px) */
const EMBERS = [
  { x: 6, y: 58, s: 3, d: 2.6, w: 0, dx: -12, dy: -30 },
  { x: 17, y: 74, s: 2, d: 3.1, w: 0.9, dx: -16, dy: -40 },
  { x: 28, y: 88, s: 3.5, d: 2.8, w: 1.7, dx: -10, dy: -34 },
  { x: 40, y: 80, s: 2, d: 2.3, w: 0.4, dx: -20, dy: -26 },
  { x: 52, y: 94, s: 2.5, d: 3.4, w: 2.2, dx: -14, dy: -32 },
  { x: 66, y: 84, s: 3, d: 2.7, w: 1.2, dx: 8, dy: -24 },
  { x: 80, y: 96, s: 2, d: 3, w: 0.6, dx: -8, dy: -28 },
  { x: 91, y: 88, s: 2.5, d: 2.5, w: 1.9, dx: 5, dy: -22 },
  // yalnızca 95+
  { x: 11, y: 92, s: 3, d: 2.2, w: 1.4, dx: -14, dy: -44 },
  { x: 23, y: 64, s: 4, d: 2, w: 0.3, dx: -22, dy: -30 },
  { x: 46, y: 90, s: 4, d: 2.1, w: 1.1, dx: -12, dy: -38 },
  { x: 59, y: 98, s: 3, d: 2.4, w: 0.2, dx: 9, dy: -34 },
  { x: 74, y: 90, s: 3.5, d: 1.9, w: 1.6, dx: -10, dy: -30 },
];
</script>

<template>
  <div class="mcc" :class="`mcc--${blaze ? 'blaze' : hot ? 'hot' : tier}`" role="img" :aria-label="`Metacritic ${value}`">
    <span class="mcc__tag"><b>{{ value }}</b></span>
    <span v-if="hot" class="mcc__embers" aria-hidden="true">
      <i
        v-for="(e, i) in embers"
        :key="i"
        :style="{ left: `${e.x}%`, top: `${e.y}%`, width: `${e.s}px`, height: `${e.s}px`, animationDuration: `${e.d}s`, animationDelay: `-${e.w}s`, '--dx': `${e.dx}px`, '--dy': `${e.dy}px` }"
      />
    </span>
  </div>
</template>

<style scoped>
.mcc {
  --c1: #7ddc45;
  --c2: #4fb325;
  --on: #0b1a04;
  position: relative;
  width: 4.1rem;
  height: 2.75rem;
  line-height: 1;
  filter: drop-shadow(0 3px 6px rgb(0 0 0 / 0.5));
}
.mcc--mid {
  --c1: #ffd75e;
  --c2: #f0b323;
  --on: #1f1600;
}
.mcc--low {
  --c1: #a33a3a;
  --c2: #6f2026;
  --on: #fff;
}
.mcc--hot {
  --c1: #ffd34d;
  --c2: #ff6a1a;
  --on: #2a0d00;
  filter: drop-shadow(0 0 9px rgb(255 122 26 / 0.65));
}
.mcc--blaze {
  --on: #fff;
  --ember: #ff7a3d;
  --glow: rgb(255 30 20 / 0.95);
  filter: drop-shadow(0 0 12px rgb(255 42 22 / 0.85));
}
.mcc--blaze .mcc__tag {
  background: linear-gradient(200deg, #ffb52e, #f5331c 42%, #b0001e);
}
.mcc--blaze b {
  text-shadow: 0 1px 3px rgb(90 0 10 / 0.75);
}
.mcc__tag {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0 0 0.3rem 0.85rem;
  background: linear-gradient(200deg, var(--c1), var(--c2));
  clip-path: polygon(0 0, 100% 0, 100% 100%, 30% 84%);
  color: var(--on);
}
.mcc__tag b {
  font-size: 1.3rem;
  font-weight: 900;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
}
/* Ekran dışındaki kartlarda tarayıcı çizimi ve animasyonu durdurur */
.mcc__embers {
  position: absolute;
  top: 0;
  right: 0;
  width: 6rem;
  height: 4.6rem;
  pointer-events: none;
  content-visibility: auto;
}
.mcc__embers i {
  position: absolute;
  border-radius: 50%;
  background: var(--ember, #ffc14d);
  box-shadow: 0 0 5px 1px var(--glow, rgb(255 106 26 / 0.9));
  opacity: 0;
  animation: mcc-rise linear infinite;
}
@keyframes mcc-rise {
  0% {
    opacity: 0;
    transform: translate(0, 6px) scale(0.6);
  }
  18% {
    opacity: 1;
  }
  55% {
    opacity: 0.85;
    transform: translate(calc(var(--dx) * 0.25), calc(var(--dy) * 0.55)) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(var(--dx), var(--dy)) scale(0.2);
  }
}
@media (max-width: 599px) {
  .mcc {
    width: 3.4rem;
    height: 2.3rem;
  }
  .mcc__tag b {
    font-size: 1.08rem;
  }
  .mcc__embers {
    width: 5rem;
    height: 3.9rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mcc__embers {
    display: none;
  }
}
</style>
