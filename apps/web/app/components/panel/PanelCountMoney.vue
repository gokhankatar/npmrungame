<script setup lang="ts">
import { formatSteamMoney } from "~/utils/platforms/steamMatch";

const props = withDefaults(
  defineProps<{
    cents: number | null | undefined;
    currency: string;
    /** ms */
    duration?: number;
  }>(),
  { duration: 950 }
);

const shown = ref(0);
const hasValue = ref(false);
let raf = 0;

function prefersReduce() {
  return (
    import.meta.client &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function animateTo(to: number) {
  if (!import.meta.client) {
    shown.value = to;
    hasValue.value = true;
    return;
  }
  cancelAnimationFrame(raf);
  if (prefersReduce()) {
    shown.value = to;
    hasValue.value = true;
    return;
  }
  const from = hasValue.value ? shown.value : 0;
  const start = performance.now();
  const dur = Math.max(280, props.duration);
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / dur);
    // easeOutCubic
    const ease = 1 - (1 - t) ** 3;
    shown.value = Math.round(from + (to - from) * ease);
    if (t < 1) raf = requestAnimationFrame(tick);
    else shown.value = to;
  };
  hasValue.value = true;
  raf = requestAnimationFrame(tick);
}

watch(
  () => props.cents,
  (v) => {
    if (v == null || !Number.isFinite(v)) {
      cancelAnimationFrame(raf);
      shown.value = 0;
      hasValue.value = false;
      return;
    }
    animateTo(Math.round(v));
  },
  { immediate: true }
);

onUnmounted(() => cancelAnimationFrame(raf));

const text = computed(() => {
  if (!hasValue.value) return "—";
  return formatSteamMoney(shown.value, props.currency).replace(
    /^[^\d−-]+/,
    ""
  );
});
</script>

<template>
  <span class="pcm">{{ text }}</span>
</template>

<style scoped>
.pcm {
  font-variant-numeric: tabular-nums;
}
</style>
