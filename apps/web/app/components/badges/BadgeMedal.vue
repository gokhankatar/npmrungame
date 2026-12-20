<script setup lang="ts">
/**
 * Küçük rozet madalyası (Keşfet satırı, profil rafı, bildirim, kademe merdiveni).
 * Malzeme kademeye göre: bronz / gümüş / altın / platin; tek seferlik zümrüt; özel holografik.
 */
import { BADGE_BY_ID, badgeMaterial, isSingle, TIER_NAMES, TIER_NAMES_EN } from "~/utils/badges/badges";

const props = withDefaults(
  defineProps<{ id: string; t: number; size?: number; title?: boolean; locked?: boolean }>(),
  { size: 28, title: true, locked: false }
);

const { locale } = useAppLocale();
const def = computed(() => BADGE_BY_ID[props.id]);
const mat = computed(() => (def.value && !props.locked ? badgeMaterial(def.value, props.t) : "locked"));
const label = computed(() => {
  const d = def.value;
  if (!d) return "";
  const en = locale.value === "en";
  const name = en ? d.nameEn : d.name;
  if (isSingle(d) || props.t <= 0) return name;
  return `${name} · ${(en ? TIER_NAMES_EN : TIER_NAMES)[props.t]}`;
});
</script>

<template>
  <span
    v-if="def"
    class="bmd"
    :data-mat="mat"
    :style="{ '--s': `${size}px` }"
    :title="title ? label : undefined"
    :aria-label="label"
    role="img"
  >
    <span class="bmd__rim" aria-hidden="true" />
    <v-icon :icon="def.icon" :size="Math.round(size * 0.5)" class="bmd__ico" />
  </span>
</template>

<style scoped>
.bmd {
  --s: 28px;
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
  width: var(--s);
  height: var(--s);
  clip-path: polygon(50% 0, 93% 25%, 93% 75%, 50% 100%, 7% 75%, 7% 25%);
  background: var(--m-face);
  color: var(--m-ink);
  filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.45));
}

.bmd__rim {
  position: absolute;
  inset: 0;
  clip-path: inherit;
  background:
    linear-gradient(160deg, rgb(255 255 255 / 0.55), transparent 42%),
    linear-gradient(-20deg, rgb(0 0 0 / 0.35), transparent 50%);
  mix-blend-mode: overlay;
}

.bmd__ico {
  position: relative;
  color: var(--m-ink) !important;
  filter: drop-shadow(0 1px 0 rgb(255 255 255 / 0.25));
}

.bmd[data-mat="bronze"] {
  --m-face: linear-gradient(145deg, #ffd2a8 0%, #d48a52 38%, #8a4a22 100%);
  --m-ink: #3b1a06;
}
.bmd[data-mat="silver"] {
  --m-face: linear-gradient(145deg, color-mix(in oklab, #ffffff var(--tn), #0f172a) 0%, color-mix(in oklab, #c7d0da var(--tn), #0f172a) 40%, #6f7c8b 100%);
  --m-ink: color-mix(in srgb, #1f2933 var(--dk), #fff);
}
.bmd[data-mat="gold"] {
  --m-face: linear-gradient(145deg, #fff6c4 0%, #f6c443 40%, #a36a10 100%);
  --m-ink: #4a2c00;
}
.bmd[data-mat="platinum"] {
  --m-face: linear-gradient(145deg, color-mix(in oklab, #f2fbff var(--tn), #0f172a) 0%, #a9e4f7 35%, #8a8ff0 70%, #4b5aa8 100%);
  --m-ink: #14204a;
}
.bmd[data-mat="emerald"] {
  --m-face: linear-gradient(145deg, color-mix(in srgb, #d1fae5 var(--gk), var(--gb)) 0%, color-mix(in srgb, #34d399 var(--gk), var(--gb)) 40%, color-mix(in srgb, #047857 var(--gk), var(--gb)) 100%);
  --m-ink: color-mix(in srgb, #022c22 var(--dk), #fff);
}
.bmd[data-mat="holo"] {
  --m-face: conic-gradient(from 0deg, #ff8fd8, #ffd36e, #7cf3c4, #7cc7ff, #b18cff, #ff8fd8);
  --m-ink: #1b1030;
  animation: bmd-spin 6s linear infinite;
}
.bmd[data-mat="locked"] {
  --m-face: linear-gradient(145deg, #3a4556 0%, color-mix(in srgb, #222b38 var(--dk), #fff) 100%);
  --m-ink: #6b7686;
}

@keyframes bmd-spin {
  to {
    filter: drop-shadow(0 2px 4px rgb(0 0 0 / 0.45)) hue-rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bmd[data-mat="holo"] {
    animation: none;
  }
}
</style>
