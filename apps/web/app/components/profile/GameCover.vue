<script setup lang="ts">
/** Dikey oyun kapağı. Kaynaklar sırayla denenir; elde yalnızca yatay görsel varsa kırpılmaz, bulanık zemin üstünde tam gösterilir. */
const props = defineProps<{ sources: string[]; alt: string; pending?: boolean }>();
const i = ref(0);
const wide = ref(false);
const src = computed(() => props.sources[i.value] || "");
watch(() => props.sources[0], () => (i.value = 0));
watch(src, () => (wide.value = false));
const onLoad = (e: Event) => {
  const el = e.target as HTMLImageElement;
  wide.value = el.naturalWidth > el.naturalHeight;
};
</script>

<template>
  <div class="gcv" :class="{ 'gcv--wide': wide, 'gcv--wait': pending }">
    <template v-if="!pending && src">
      <img v-if="wide" class="gcv__blur" :src="src" alt="" aria-hidden="true" />
      <img :key="src" class="gcv__img" :src="src" :alt="alt" loading="lazy" @load="onLoad" @error="i++" />
    </template>
    <v-icon v-else-if="!pending" icon="mdi-gamepad-variant-outline" size="36" />
  </div>
</template>

<style scoped>
.gcv { position: relative; display: grid; place-items: center; overflow: hidden; width: 100%; aspect-ratio: 2 / 3; border: 1px solid rgb(148 163 184 / 0.16); border-radius: 0.7rem; background: linear-gradient(135deg, color-mix(in srgb, #0f1a2b var(--dk), #fff), color-mix(in srgb, #0a0f18 var(--dk), #fff)); box-shadow: 0 8px 18px rgb(0 0 0 / calc(0.28 * var(--sh))); color: color-mix(in oklab, rgb(102 192 244 / 0.55) var(--tk), rgb(11 18 32 / 0.75)); }
.gcv img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.gcv--wide .gcv__img { object-fit: contain; }
.gcv--wide .gcv__blur { filter: blur(14px) brightness(0.6); transform: scale(1.25); }
.gcv--wait { animation: gcv 1s ease-in-out infinite alternate; background: rgb(148 163 184 / 0.2); }
@keyframes gcv { to { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .gcv--wait { animation: none; } }
</style>
