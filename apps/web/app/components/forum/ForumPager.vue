<script setup lang="ts">
/** Sayfa numaraları gerçek bağlantı: arama motoru da sonraki sayfaları gezebilsin */
const props = defineProps<{ page: number; total: number; pageSize: number }>();
const route = useRoute();
const count = computed(() => Math.ceil(props.total / props.pageSize) || 1);
const pages = computed(() => {
  const near = new Set([1, count.value, props.page - 1, props.page, props.page + 1]);
  return [...near].filter((p) => p >= 1 && p <= count.value).sort((a, b) => a - b);
});
const to = (p: number) => ({ path: route.path, query: { ...route.query, sayfa: p > 1 ? String(p) : undefined } });
</script>

<template>
  <nav v-if="count > 1" class="fp" :aria-label="tt('Sayfalar')">
    <NuxtLink v-if="page > 1" :to="to(page - 1)" :aria-label="tt('Önceki sayfa')"><v-icon icon="mdi-chevron-left" size="20" /></NuxtLink>
    <template v-for="(p, i) in pages" :key="p">
      <span v-if="i && p - pages[i - 1]! > 1" aria-hidden="true">…</span>
      <NuxtLink :to="to(p)" :aria-current="p === page ? 'page' : undefined" :class="{ on: p === page }">{{ p }}</NuxtLink>
    </template>
    <NuxtLink v-if="page < count" :to="to(page + 1)" :aria-label="tt('Sonraki sayfa')"><v-icon icon="mdi-chevron-right" size="20" /></NuxtLink>
  </nav>
</template>

<style scoped>
.fp { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 0.35rem; margin-top: 1.25rem; }
.fp a { display: grid; place-items: center; min-width: 2.75rem; height: 2.75rem; border: 1px solid rgb(var(--ink) / 0.14); border-radius: 0.8rem; color: inherit; font-weight: 750; text-decoration: none; }
.fp a.on { border-color: transparent; background: #34d399; color: #04150e; }
</style>
