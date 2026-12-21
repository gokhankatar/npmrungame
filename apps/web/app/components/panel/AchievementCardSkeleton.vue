<script setup lang="ts">
/** Başarım listesi yüklenirken kart iskeleti (Xbox / PlayStation / Epic oyun sayfaları) */
withDefaults(defineProps<{ count?: number }>(), { count: 8 });
</script>

<template>
  <ul class="acs" aria-busy="true" aria-hidden="true">
    <li v-for="n in count" :key="n" class="acs__card" :style="{ '--i': n }">
      <span class="acs__icon" />
      <div class="acs__lines">
        <span class="acs__l acs__l--title" />
        <span class="acs__l acs__l--desc" />
        <span class="acs__l acs__l--time" />
      </div>
      <span class="acs__pts" />
      <span class="acs__shine" />
    </li>
  </ul>
</template>

<style scoped>
.acs {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}
.acs__card {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.9rem;
  align-items: center;
  padding: 0.85rem 1rem;
  border-radius: 0.55rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.035);
}
.acs__icon {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.08);
}
.acs__lines {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.acs__l {
  display: block;
  height: 0.65rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
}
.acs__l--title {
  width: 70%;
  height: 0.8rem;
}
.acs__l--desc {
  width: 90%;
}
.acs__l--time {
  width: 40%;
}
.acs__pts {
  width: 2.6rem;
  height: 1.1rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
}
.acs__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 20%, rgb(var(--ink) / 0.06) 50%, transparent 80%);
  transform: translateX(-100%);
  animation: acs-shine 1.4s ease-in-out infinite;
  animation-delay: calc(var(--i, 0) * 0.05s);
}
@keyframes acs-shine {
  to {
    transform: translateX(100%);
  }
}
@media (max-width: 760px) {
  .acs {
    grid-template-columns: 1fr;
  }
}
@media (prefers-reduced-motion: reduce) {
  .acs__shine {
    animation: none;
  }
}
</style>
