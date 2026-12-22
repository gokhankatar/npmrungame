<script setup lang="ts">
/** Paragraf iskeleti: metin (ör. Türkçe çevirisi) gelene kadar parlayan satırlar */
const props = withDefaults(defineProps<{ lines?: number; label?: string }>(), { lines: 4, label: "" });
const WIDTHS = [100, 96, 92, 98, 88, 94, 72];
const rows = computed(() => Array.from({ length: props.lines }, (_, i) => (i === props.lines - 1 ? 62 : WIDTHS[i % WIDTHS.length])));
</script>

<template>
  <div class="tsk" role="status" aria-busy="true" :aria-label="label || undefined">
    <span v-for="(w, i) in rows" :key="i" class="tsk__line" :style="{ width: `${w}%`, '--i': i }" />
    <small v-if="label" class="tsk__label"><v-icon icon="mdi-translate" size="13" /> {{ label }}</small>
  </div>
</template>

<style scoped>
.tsk { display: flex; flex-direction: column; gap: 0.62rem; padding: 0.2rem 0; }
.tsk__line {
  display: block;
  height: 0.78rem;
  border-radius: 999px;
  background: linear-gradient(90deg, rgb(148 163 184 / 0.1) 0%, rgb(148 163 184 / 0.1) 35%, rgb(148 163 184 / 0.24) 50%, rgb(148 163 184 / 0.1) 65%, rgb(148 163 184 / 0.1) 100%);
  background-size: 300% 100%;
  animation: tsk-shine 1.5s ease-in-out infinite, tsk-in 0.35s ease both;
  animation-delay: calc(var(--i) * 0.08s), calc(var(--i) * 0.05s);
}
.tsk__label { display: inline-flex; align-items: center; gap: 0.25rem; margin-top: 0.2rem; font-size: 0.72rem; opacity: 0.5; }
@keyframes tsk-shine { from { background-position: 100% 0; } to { background-position: -50% 0; } }
@keyframes tsk-in { from { opacity: 0; transform: translateY(3px); } }
@media (prefers-reduced-motion: reduce) { .tsk__line { animation: none; } }
</style>
