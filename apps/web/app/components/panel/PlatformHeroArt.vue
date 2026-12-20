<script setup lang="ts">
/**
 * Platform sayfasının üst kartına arka plan: son oynanan oyunun geniş görseli (IGDB), bulunamazsa
 * platformun verdiği kapak bulanık. Kartın kendisi `position: relative; overflow: hidden` olmalı.
 */
const props = defineProps<{ game: string | null | undefined; fallback?: string | null; tint?: string; logo?: string; fade?: boolean }>();
const { authGet } = useQuiz();
const art = ref<string | null>(null);
const loaded = ref(false);

watch(
  () => props.game,
  async (name) => {
    loaded.value = false;
    art.value = null;
    const n = String(name || "").trim();
    if (!n) return;
    const r = await authGet<{ url: string | null }>(`/api/games/banner?name=${encodeURIComponent(n)}`).catch(() => null);
    if (props.game === name) art.value = r?.url || null;
  },
  { immediate: true }
);
const src = computed(() => art.value || props.fallback || null);
</script>

<template>
  <div v-if="src" class="pha" :class="{ 'pha--soft': !art, 'pha--on': loaded, 'pha--fade': fade }" :style="tint ? { '--pha-tint': tint } : undefined" aria-hidden="true">
    <img :src="src" alt="" referrerpolicy="no-referrer" @load="loaded = true" />
    <span class="pha__veil" />
    <v-icon v-if="logo" :icon="logo" class="pha__logo" />
  </div>
</template>

<style scoped>
.pha {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.5s ease;
}
.pha--on {
  opacity: 1;
}
.pha img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 30%;
  transform: scale(1.03);
}
.pha--soft img {
  filter: blur(18px) saturate(1.2);
  transform: scale(1.2);
}
/* fade: alt kenar sayfaya karışır (kart çerçevesi yok) */
.pha--fade {
  -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 70%, transparent 100%);
  mask-image: linear-gradient(180deg, #000 0%, #000 70%, transparent 100%);
}
.pha__logo {
  position: absolute;
  top: 1.1rem;
  right: 1.3rem;
  font-size: 3.4rem !important;
  color: var(--pha-tint, #107c10);
  filter: drop-shadow(0 4px 18px rgb(0 0 0 / 0.6));
  opacity: 0.95;
}
.pha__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgb(6 10 18 / 0.94) 0%, rgb(6 10 18 / 0.78) 38%, rgb(6 10 18 / 0.35) 75%, rgb(6 10 18 / 0.55) 100%),
    linear-gradient(180deg, transparent 40%, color-mix(in srgb, var(--pha-tint, #107c10) 22%, transparent) 100%);
}
@media (max-width: 640px) {
  .pha__logo {
    top: 0.8rem;
    right: 0.9rem;
    font-size: 2.4rem !important;
  }
  .pha__veil {
    background:
      linear-gradient(180deg, rgb(6 10 18 / 0.55) 0%, rgb(6 10 18 / 0.9) 70%),
      linear-gradient(180deg, transparent 40%, color-mix(in srgb, var(--pha-tint, #107c10) 22%, transparent) 100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .pha {
    transition: none;
  }
}
</style>
