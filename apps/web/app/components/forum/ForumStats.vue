<script setup lang="ts">
/** Görüntülenme, cevap ve beğeni sayıları */
const props = defineProps<{ views: number; replies: number; likes: number }>();
/** 1.240 → 1,2 B (İngilizcede 1.2K) */
const nf = (n: number) => n.toLocaleString(dateLocale(), n >= 1000 ? { notation: "compact", maximumFractionDigits: 1 } : undefined);
const items = computed(() => [
  { key: "g", icon: "mdi-eye-outline", n: props.views, label: tt("{0} görüntülenme", [props.views]) },
  { key: "c", icon: "mdi-comment-text-outline", n: props.replies, label: tt("{0} cevap", [props.replies]) },
  { key: "b", icon: props.likes ? "mdi-heart" : "mdi-heart-outline", n: props.likes, label: tt("{0} beğeni", [props.likes]) },
]);
</script>

<template>
  <ul class="fst">
    <li v-for="i in items" :key="i.key" :class="[`fst__${i.key}`, { zero: !i.n }]" :title="i.label" :aria-label="i.label"><v-icon :icon="i.icon" size="16" /><b aria-hidden="true">{{ nf(i.n) }}</b></li>
  </ul>
</template>

<style scoped>
.fst { display: flex; flex-wrap: wrap; gap: 0.4rem; margin: 0.75rem 0 0; padding: 0; list-style: none; }
.fst li { --c: #7dd3fc; --l: #075985; display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.32rem 0.75rem 0.32rem 0.6rem; border: 1px solid color-mix(in srgb, var(--c) 34%, transparent); border-radius: 99px; background: color-mix(in srgb, color-mix(in srgb, var(--c) 15%, #0d121e) var(--dk), color-mix(in srgb, var(--c) 22%, #fff)); color: color-mix(in oklab, var(--c) var(--ck), var(--l)); font-size: 0.84rem; font-variant-numeric: tabular-nums; }
.fst b { font-weight: 800; }
.fst .fst__c { --c: #6ee7b7; --l: #065f46; }
.fst .fst__b { --c: #fda4af; --l: #9f1239; }
.fst li.zero { border-color: rgb(var(--ink) / 0.12); background: color-mix(in srgb, #121827 var(--dk), #f4f6fa); color: color-mix(in oklab, #a8b5c8 var(--tk), #334155); }
</style>
