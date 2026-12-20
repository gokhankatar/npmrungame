<script setup lang="ts">
/**
 * Keşfet avatarı — yüklenirken avatar boyutunda iskelet (nabız), yüklenince yumuşak
 * geçiş, hata olursa baş harf. Boyut / kenarlık, ebeveynin verdiği sınıflardan gelir
 * (ör. class="disc__av disc__av--lg").
 *
 * referrerpolicy="no-referrer": Google profil fotoğrafları (lh3.googleusercontent.com)
 * yönlendiren site bilgisiyle sık istekte 403/429 dönebiliyor → kırık avatar.
 */
const props = defineProps<{
  src?: string | null;
  name?: string | null;
}>();

type State = "loading" | "ok" | "error";
const state = ref<State>(props.src ? "loading" : "error");
const imgEl = ref<HTMLImageElement | null>(null);

watch(
  () => props.src,
  (s) => {
    state.value = s ? "loading" : "error";
  }
);

const initial = computed(
  () => (String(props.name || "").trim().slice(0, 1) || "?").toLocaleUpperCase("tr")
);

// SSR'da görsel hidrasyondan önce yüklenmiş/patlamış olabilir: olaylar kaçırılır
onMounted(() => {
  const el = imgEl.value;
  if (el && el.complete) state.value = el.naturalWidth > 0 ? "ok" : "error";
});
</script>

<template>
  <span
    class="dav"
    :class="`dav--${state}`"
    :role="name ? 'img' : undefined"
    :aria-label="name || undefined"
  >
    <img
      v-if="src && state !== 'error'"
      ref="imgEl"
      :src="src"
      alt=""
      referrerpolicy="no-referrer"
      decoding="async"
      class="dav__img"
      @load="state = 'ok'"
      @error="state = 'error'"
    />
    <span v-if="state === 'error'" class="dav__fb" aria-hidden="true">{{ initial }}</span>
  </span>
</template>

<style scoped>
.dav {
  position: relative;
  display: inline-grid;
  place-items: center;
  overflow: hidden;
  border-radius: 999px;
  flex-shrink: 0;
  vertical-align: middle;
}

.dav--loading {
  background: linear-gradient(
    100deg,
    rgb(var(--ink) / 0.06) 20%,
    rgb(var(--ink) / 0.16) 45%,
    rgb(var(--ink) / 0.06) 70%
  );
  background-size: 220% 100%;
  animation: dav-shimmer 1.15s ease-in-out infinite;
}

.dav__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity 0.25s ease;
}

.dav--ok .dav__img {
  opacity: 1;
}

.dav--error {
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: var(--disc-accent-soft, #6ee7b7);
  font-weight: 850;
  text-transform: uppercase;
}

@keyframes dav-shimmer {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -120% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dav--loading {
    animation: none;
  }
  .dav__img {
    transition: none;
  }
}
</style>
