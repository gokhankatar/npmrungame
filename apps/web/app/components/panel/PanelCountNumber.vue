<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    value: number | string | null | undefined;
    /** 1.1K / 2.5M kısaltma */
    compact?: boolean;
    duration?: number;
  }>(),
  { compact: true, duration: 950 }
);

const shown = ref(0);
const hasValue = ref(false);
let raf = 0;

function toNum(raw: number | string | null | undefined) {
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : Number(String(raw));
  return Number.isFinite(n) ? n : null;
}

function formatCount(n: number) {
  if (props.compact) {
    if (n >= 1_000_000) {
      const m = n / 1_000_000;
      return m >= 10
        ? `${Math.round(m)}M`
        : `${m.toFixed(1).replace(/\.0$/, "")}M`;
    }
    if (n >= 1000) {
      const k = n / 1000;
      return k >= 10
        ? `${Math.round(k)}K`
        : `${k.toFixed(1).replace(/\.0$/, "")}K`;
    }
  }
  return Math.round(n).toLocaleString(dateLocale());
}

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
    const ease = 1 - (1 - t) ** 3;
    shown.value = Math.round(from + (to - from) * ease);
    if (t < 1) raf = requestAnimationFrame(tick);
    else shown.value = to;
  };
  hasValue.value = true;
  raf = requestAnimationFrame(tick);
}

watch(
  () => props.value,
  (v) => {
    const n = toNum(v);
    if (n == null) {
      cancelAnimationFrame(raf);
      shown.value = 0;
      hasValue.value = false;
      return;
    }
    animateTo(Math.round(n));
  },
  { immediate: true }
);

onUnmounted(() => cancelAnimationFrame(raf));

const text = computed(() =>
  hasValue.value ? formatCount(shown.value) : "—"
);
</script>

<template>
  <span class="pcn">{{ text }}</span>
</template>

<style scoped>
.pcn {
  font-variant-numeric: tabular-nums;
}
</style>
