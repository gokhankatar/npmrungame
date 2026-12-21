<script setup lang="ts">
/** Platform sayfası açılırken büyük bannerın yerini tutan iskelet (PlatformHeroArt ile aynı ölçü). */
</script>

<template>
  <div class="phs" aria-busy="true" aria-hidden="true">
    <span class="phs__shine" />
    <span class="phs__logo" />
    <div class="phs__id">
      <span class="phs__av" />
      <div class="phs__lines">
        <span class="phs__l phs__l--name" />
        <span class="phs__l phs__l--meta" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.phs {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: clamp(15rem, 30vw, 21rem);
  margin-bottom: 0.6rem;
  padding: 1.4rem 1.5rem 3.2rem;
  border-radius: 1.25rem 1.25rem 0 0;
  background: linear-gradient(180deg, rgb(var(--ink) / 0.07) 0%, rgb(var(--ink) / 0.04) 70%, transparent 100%);
}
.phs__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, transparent 20%, rgb(var(--ink) / 0.06) 50%, transparent 80%);
  transform: translateX(-100%);
  animation: phs-shine 1.4s ease-in-out infinite;
}
.phs__logo {
  position: absolute;
  top: 1.1rem;
  right: 1.3rem;
  width: 3.2rem;
  height: 3.2rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
}
.phs__id {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.phs__av {
  width: 4.5rem;
  height: 4.5rem;
  flex: none;
  border-radius: 0.9rem;
  background: rgb(var(--ink) / 0.09);
}
.phs__lines {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  flex: 1;
}
.phs__l {
  display: block;
  height: 0.8rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.09);
}
.phs__l--name {
  width: min(16rem, 70%);
  height: 1.5rem;
}
.phs__l--meta {
  width: min(11rem, 50%);
}
@keyframes phs-shine {
  to {
    transform: translateX(100%);
  }
}
@media (max-width: 640px) {
  .phs {
    padding: 4rem 0.9rem 2.4rem;
  }
  .phs__logo {
    width: 2.4rem;
    height: 2.4rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .phs__shine {
    animation: none;
  }
}
</style>
