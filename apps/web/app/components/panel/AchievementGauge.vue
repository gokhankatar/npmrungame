<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
/**
 * Oyun sayfası bannerının sağ altındaki yuvarlak başarım göstergesi (Epic / Xbox / PlayStation).
 * Açılışta halka dolarak gelir; %100 olunca altın rengine döner.
 */
const { tx } = useAppLocale();
const props = withDefaults(defineProps<{ pct: number; done: number; total: number; color?: string; label?: string; large?: boolean }>(), {
  color: "#26bbff",
  label: "",
});
const R = 42;
const C = 2 * Math.PI * R;
const shown = ref(0);
onMounted(() => requestAnimationFrame(() => (shown.value = props.pct)));
watch(
  () => props.pct,
  (v) => (shown.value = v)
);
const full = computed(() => props.pct >= 100);
const ring = computed(() => (full.value ? "#f5c84c" : props.color));
const offset = computed(() => C * (1 - Math.max(0, Math.min(100, shown.value)) / 100));
</script>

<template>
  <div class="agg" :class="{ 'agg--full': full, 'agg--lg': large }" :style="{ '--agg': ring }" role="img" :aria-label="`%${pct} · ${done}/${total}`">
    <div class="agg__dial">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle class="agg__track" cx="50" cy="50" :r="R" />
        <circle class="agg__arc" cx="50" cy="50" :r="R" :stroke-dasharray="C" :stroke-dashoffset="offset" />
      </svg>
      <div class="agg__center">
        <v-icon icon="mdi-trophy" :size="large ? 22 : 14" class="agg__cup" />
        <strong>{{ pct }}<small>%</small></strong>
      </div>
    </div>
    <span class="agg__count">
      <b>{{ done }}</b>/{{ total }}
      {{ label || tx("panel.story.ach") }}
    </span>
  </div>
</template>

<style scoped>
.agg {
  display: grid;
  justify-items: center;
  gap: 0.3rem;
  color: #f8fafc;
  filter: drop-shadow(0 4px 14px rgb(0 0 0 / 0.55));
}
.agg__dial {
  position: relative;
  width: 4.3rem;
  height: 4.3rem;
}
.agg__dial svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
  overflow: visible;
}
.agg__track {
  fill: none;
  stroke: rgb(255 255 255 / 0.12);
  stroke-width: 8;
}
.agg__arc {
  fill: none;
  stroke: var(--agg);
  stroke-width: 8;
  stroke-linecap: round;
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--agg) 70%, transparent));
  transition: stroke-dashoffset 1.1s cubic-bezier(0.22, 1, 0.36, 1);
}
.agg__center {
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  justify-items: center;
}
.agg__center strong {
  font-size: 1.05rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
}
.agg__center small {
  margin-left: 0.05rem;
  font-size: 0.62rem;
  font-weight: 800;
  opacity: 0.8;
}
.agg__cup {
  color: var(--agg);
  margin-bottom: 0.05rem;
}
.agg__count {
  font-size: 0.7rem;
  font-weight: 650;
  color: rgb(226 232 240 / 0.8);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.agg__count b {
  color: #f8fafc;
  font-weight: 850;
}
@media (max-width: 640px) {
  .agg__dial {
    width: 3.6rem;
    height: 3.6rem;
  }
  .agg__center strong {
    font-size: 0.9rem;
  }
}
.agg--lg {
  gap: 0.55rem;
}
.agg--lg .agg__dial {
  width: clamp(6.2rem, 4.6rem + 4vw, 8.6rem);
  height: clamp(6.2rem, 4.6rem + 4vw, 8.6rem);
}
.agg--lg .agg__dial::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: rgb(5 9 18 / 0.68);
}
.agg--lg .agg__dial svg {
  position: relative;
}
.agg--lg .agg__center strong {
  font-size: clamp(1.55rem, 1.2rem + 1vw, 2.1rem);
}
.agg--lg .agg__center small {
  font-size: 0.5em;
}
.agg--lg .agg__count {
  font-size: 0.95rem;
}
@media (prefers-reduced-motion: reduce) {
  .agg__arc {
    transition: none;
  }
}
</style>
