<script setup lang="ts">
defineProps<{
  ctaTo: string;
  ctaLabel: string;
}>();

const items = [
  { icon: "mdi-chart-box-outline", label: tt("Oyun İstatistikleri") },
  { icon: "mdi-trophy-outline", label: tt("Başarımlar") },
  { icon: "mdi-clock-outline", label: tt("Oyun Süreleri") },
  { icon: "mdi-gamepad-variant-outline", label: tt("Daha Fazlası…") },
];
</script>

<template>
  <section class="ban" aria-label="OyunTakip">
    <div class="ban__stripes" aria-hidden="true" />
    <div class="ban__glow" aria-hidden="true" />

    <div class="ban__center">
      <img
        src="/media/brand/oyuntakip-logo.png"
        :alt="tt('Oyun Takip logosu')"
        class="ban__logo"
        width="180"
        height="180"
        loading="lazy"
      />
      <p class="ban__sub">{{ tt("Deneyimini keşfet") }}</p>
    </div>

    <div class="ban__bar">
      <ul class="ban__items">
        <li v-for="it in items" :key="it.label">
          <v-icon :icon="it.icon" size="18" />
          <span>{{ it.label }}</span>
        </li>
      </ul>
      <NuxtLink :to="ctaTo" class="ban__cta">
        <v-icon icon="mdi-bell-ring-outline" size="18" />
        {{ ctaLabel }}
      </NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.ban {
  position: relative;
  overflow: hidden;
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  width: calc(100% - 2.5rem);
  margin: 0 auto 3rem;
  padding: clamp(1.6rem, 4vw, 2.4rem) clamp(1rem, 3vw, 2rem) 1.1rem;
  border-radius: 1.25rem;
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
  background:
    radial-gradient(ellipse 60% 90% at 50% 0%, color-mix(in srgb, rgb(16 185 129 / 0.22) var(--gk), rgb(37 99 235 / 0.1)), transparent 70%),
    linear-gradient(180deg, color-mix(in srgb, rgb(10 16 26 / 0.92) var(--dk), #fff), color-mix(in srgb, rgb(7 11 20 / 0.96) var(--dk), #fff));
  box-shadow: 0 24px 60px rgb(0 0 0 / calc(0.4 * var(--sh)));
}

.ban__stripes {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(
      115deg,
      transparent 0 8%,
      color-mix(in srgb, rgb(52 211 153 / 0.5) var(--gk), rgb(37 99 235 / 0.5)) 8% 8.4%,
      transparent 8.4% 10%,
      color-mix(in srgb, rgb(52 211 153 / 0.25) var(--gk), rgb(37 99 235 / 0.25)) 10% 10.3%,
      transparent 10.3%
    ),
    linear-gradient(
      -115deg,
      transparent 0 8%,
      color-mix(in srgb, rgb(52 211 153 / 0.5) var(--gk), rgb(37 99 235 / 0.5)) 8% 8.4%,
      transparent 8.4% 10%,
      color-mix(in srgb, rgb(52 211 153 / 0.25) var(--gk), rgb(37 99 235 / 0.25)) 10% 10.3%,
      transparent 10.3%
    );
  mask-image: linear-gradient(180deg, #000, transparent 85%);
}

.ban__glow {
  position: absolute;
  left: 50%;
  top: 38%;
  width: 22rem;
  height: 22rem;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, rgb(52 211 153 / 0.2) var(--gk), rgb(37 99 235 / 0.2)), transparent 65%);
  animation: ban-pulse 4s ease-in-out infinite;
  pointer-events: none;
}

.ban__center {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.35rem;
  text-align: center;
}

.ban__logo {
  width: clamp(8rem, 22vw, 11.5rem);
  height: auto;
  aspect-ratio: 1;
  border-radius: 50%;
  filter: drop-shadow(0 0 28px rgb(52 211 153 / 0.4));
}

.ban__sub {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgb(232 238 247 / 0.6) var(--tn), rgb(11 18 32 / 0.8));
}

.ban__bar {
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
  margin-top: 1.6rem;
  padding-top: 0.9rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
}

.ban__items {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.25rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ban__items li {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  font-weight: 700;
  color: color-mix(in oklab, rgb(232 238 247 / 0.9) var(--tn), rgb(11 18 32 / 1));
}

.ban__items .v-icon {
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
}

.ban__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.5rem 1rem;
  border-radius: 0.8rem;
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.55) var(--gk), rgb(37 99 235 / 0.55));
  background: color-mix(in srgb, rgb(52 211 153 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #d1fae5 var(--gk), var(--gt));
  font-size: 0.85rem;
  font-weight: 800;
  text-decoration: none;
  transition:
    background 0.2s,
    transform 0.2s;
}

.ban__cta:hover {
  background: color-mix(in srgb, rgb(52 211 153 / 0.22) var(--gk), rgb(37 99 235 / 0.22));
  transform: translateY(-1px);
}

@keyframes ban-pulse {
  0%,
  100% {
    opacity: 0.7;
    scale: 1;
  }
  50% {
    opacity: 1;
    scale: 1.12;
  }
}

@media (max-width: 640px) {
  .ban__bar {
    justify-content: center;
  }

  .ban__items {
    justify-content: center;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ban__glow {
    animation: none;
  }
}
</style>
