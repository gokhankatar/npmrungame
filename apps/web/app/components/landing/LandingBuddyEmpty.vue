<script setup lang="ts">
defineProps<{
  title: string;
  text: string;
}>();
</script>

<template>
  <div class="be" role="status">
    <svg
      class="be__art"
      viewBox="0 0 320 170"
      fill="none"
      aria-hidden="true"
    >
      <!-- zemin gölgesi -->
      <ellipse cx="160" cy="150" rx="118" ry="11" fill="rgba(52,211,153,0.07)" />
      <ellipse cx="160" cy="150" rx="70" ry="6" fill="rgba(52,211,153,0.1)" />

      <!-- uzak ağaç silüetleri -->
      <path
        d="M36 148 54 98l18 50Zm22 0 20-62 22 62Zm226 0-16-52-18 52Zm-24 0-14-40-16 40Z"
        fill="rgba(148,163,184,0.1)"
      />

      <!-- yörünge -->
      <ellipse
        cx="160"
        cy="86"
        rx="104"
        ry="38"
        stroke="rgba(52,211,153,0.28)"
        stroke-width="1.4"
        stroke-dasharray="3 7"
        transform="rotate(-8 160 86)"
      />

      <!-- oyun kolu -->
      <g stroke="#34d399" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
        <path
          d="M104 70c-10 0-18 7-21 22l-8 36c-2 9 3 15 11 15 6 0 11-4 15-9l11-14h56l11 14c4 5 9 9 15 9 8 0 13-6 11-15l-8-36c-3-15-11-22-21-22Z"
          fill="rgba(52,211,153,0.08)"
        />
        <!-- yön tuşu -->
        <path d="M114 86v18M105 95h18" />
        <!-- aksiyon tuşları -->
        <circle cx="204" cy="88" r="4.2" />
        <circle cx="218" cy="98" r="4.2" />
        <!-- joystickler -->
        <circle cx="140" cy="108" r="6" />
        <circle cx="180" cy="108" r="6" />
      </g>

      <!-- ışıltılar -->
      <g fill="#6ee7b7">
        <path d="M262 40l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" />
        <path d="M56 52l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" opacity="0.7" />
        <circle cx="236" cy="124" r="2.2" opacity="0.6" />
        <circle cx="92" cy="30" r="2" opacity="0.5" />
      </g>

      <!-- zzz -->
      <g
        fill="none"
        stroke="rgba(167,243,208,0.7)"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M228 46h10l-10 12h10" />
        <path d="M246 28h7l-7 8h7" opacity="0.7" />
      </g>
    </svg>

    <h3 class="be__title">{{ title }}</h3>
    <p class="be__text">{{ text }}</p>
    <div v-if="$slots.default" class="be__actions">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.be {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  margin-top: 1rem;
  padding: 1.5rem 1rem 1.6rem;
  text-align: center;
  border-radius: 1.1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background:
    radial-gradient(
      60% 55% at 50% 0%,
      color-mix(in srgb, rgba(52, 211, 153, 0.09) var(--gk), rgb(37 99 235 / 0.09)),
      transparent 70%
    ),
    rgb(var(--ink) / 0.02);
}

.be__art {
  width: min(100%, 20rem);
  height: auto;
  margin-bottom: 0.4rem;
}

.be__title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--land-ink, #e8eef7);
}

.be__text {
  margin: 0;
  max-width: 26rem;
  font-size: 0.88rem;
  line-height: 1.5;
  color: var(--land-muted, rgba(232, 238, 247, 0.68));
}

.be__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 0.7rem;
}
</style>
