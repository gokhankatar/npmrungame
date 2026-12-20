<script setup lang="ts">
/** PSN (yatay kart) ve Xbox (kare kapaklı dikey kart) yüklenirken iskelet — Steam/Epic ile aynı parıltı */
withDefaults(
  defineProps<{
    variant?: "psn" | "xbox";
    count?: number;
  }>(),
  { variant: "psn", count: 9 }
);
</script>

<template>
  <ul
    class="pcs"
    :class="`pcs--${variant}`"
    aria-busy="true"
    aria-label="Loading"
  >
    <li v-for="i in count" :key="i" class="pcs__card">
      <div class="pcs__media">
        <span class="pcs__shine" />
      </div>
      <div class="pcs__body">
        <i class="pcs__line pcs__line--title" />
        <i class="pcs__line pcs__line--sub" />
        <i v-if="variant === 'psn'" class="pcs__line pcs__line--chip" />
        <i class="pcs__line pcs__line--bar" />
      </div>
    </li>
  </ul>
</template>

<style scoped>
.pcs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}
.pcs--psn {
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
}
.pcs--xbox {
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.85rem;
}

.pcs__card {
  display: flex;
  overflow: hidden;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: color-mix(in srgb, #0a0e14 var(--dk), #fff);
  box-shadow: 0 6px 18px rgb(0 0 0 / calc(0.28 * var(--sh)));
}
.pcs--psn .pcs__card {
  min-height: 7.25rem;
}
.pcs--xbox .pcs__card {
  flex-direction: column;
}

.pcs__media {
  position: relative;
  overflow: hidden;
  background: linear-gradient(145deg, color-mix(in srgb, #1a222c var(--dk), #fff) 0%, color-mix(in srgb, #0e1319 var(--dk), #fff) 100%);
}
.pcs--psn .pcs__media {
  width: 5rem;
  flex: 0 0 5rem;
}
.pcs--xbox .pcs__media {
  aspect-ratio: 1 / 1;
}

.pcs__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    110deg,
    transparent 22%,
    color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08)) 45%,
    transparent 68%
  );
  background-size: 220% 100%;
  animation: pcs-shine 1.4s ease-in-out infinite;
}

.pcs__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.75rem 0.85rem;
}

.pcs__line {
  display: block;
  height: 0.72rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.12);
}
.pcs__line--title {
  width: 78%;
  height: 0.8rem;
}
.pcs__line--sub {
  width: 46%;
  opacity: 0.8;
}
.pcs__line--chip {
  width: 3.6rem;
  height: 1.1rem;
  opacity: 0.7;
}
.pcs__line--bar {
  width: 100%;
  height: 0.28rem;
  opacity: 0.7;
}

@keyframes pcs-shine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -80% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pcs__shine {
    animation: none;
  }
}
</style>
