<script setup lang="ts">
withDefaults(
  defineProps<{
    /** page = akış + oyuncu kartları; feed = sadece satırlar */
    variant?: "page" | "feed";
    feedCount?: number;
    cardCount?: number;
  }>(),
  {
    variant: "page",
    feedCount: 6,
    cardCount: 6,
  }
);
</script>

<template>
  <div
    class="dsk"
    :data-variant="variant"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <span class="dsk__sr">{{ tt("İçerik yükleniyor…") }}</span>

    <section class="dsk__section">
      <div class="dsk__head">
        <span class="dsk__bar dsk__bar--title" />
        <span v-if="variant === 'page'" class="dsk__bar dsk__bar--link" />
      </div>
      <div class="dsk__feed">
        <div
          v-for="i in feedCount"
          :key="`feed-${i}`"
          class="dsk__row"
          :style="{ '--i': i - 1 }"
        >
          <span class="dsk__av" />
          <div class="dsk__row-text">
            <span class="dsk__bar dsk__bar--line" />
            <span class="dsk__bar dsk__bar--time" />
          </div>
          <span class="dsk__thumb" />
        </div>
      </div>
    </section>

    <section v-if="variant === 'page'" class="dsk__section">
      <div class="dsk__head">
        <span class="dsk__bar dsk__bar--title" />
      </div>
      <div class="dsk__grid">
        <div
          v-for="i in cardCount"
          :key="`card-${i}`"
          class="dsk__card"
          :style="{ '--i': i - 1 }"
        >
          <div class="dsk__card-head">
            <span class="dsk__av dsk__av--lg" />
            <div class="dsk__card-who">
              <span class="dsk__bar dsk__bar--name" />
              <span class="dsk__bar dsk__bar--meta" />
            </div>
          </div>
          <span class="dsk__bar dsk__bar--chip" />
          <div class="dsk__thumbs">
            <span v-for="t in 4" :key="t" class="dsk__mini" />
          </div>
          <span class="dsk__bar dsk__bar--btn" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.dsk {
  display: grid;
  gap: 2rem;
  margin-top: 0.35rem;
}

.dsk__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.dsk__section {
  display: grid;
  gap: 0.85rem;
}

.dsk__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.dsk__feed {
  display: grid;
  gap: 0.5rem;
}

.dsk__row {
  display: grid;
  grid-template-columns: 2.6rem minmax(0, 1fr) 6.1rem;
  gap: 0.85rem;
  align-items: center;
  padding: 0.8rem 0.9rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.07);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  animation: dsk-rise 0.45s ease both;
  animation-delay: calc(var(--i, 0) * 0.04s);
}

.dsk__row-text {
  display: grid;
  gap: 0.4rem;
  min-width: 0;
}

.dsk__av {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  position: relative;
  overflow: hidden;
}

.dsk__av--lg {
  width: 3rem;
  height: 3rem;
}

.dsk__thumb {
  width: 6.1rem;
  height: 3.45rem;
  border-radius: 0.55rem;
  background: rgb(var(--ink) / 0.08);
  position: relative;
  overflow: hidden;
}

.dsk__bar {
  display: block;
  height: 0.7rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  position: relative;
  overflow: hidden;
}

.dsk__bar--title {
  width: 4.5rem;
  height: 1rem;
}

.dsk__bar--link {
  width: 5rem;
  height: 0.7rem;
}

.dsk__bar--line {
  width: 78%;
  max-width: 22rem;
  height: 0.78rem;
}

.dsk__bar--time {
  width: 4.2rem;
  height: 0.55rem;
  opacity: 0.75;
}

.dsk__bar--name {
  width: 7.5rem;
  height: 0.85rem;
}

.dsk__bar--meta {
  width: 5rem;
  height: 0.55rem;
  opacity: 0.75;
}

.dsk__bar--chip {
  width: 6.5rem;
  height: 1.15rem;
  border-radius: 0.55rem;
}

.dsk__bar--btn {
  width: 100%;
  height: 2.15rem;
  border-radius: 0.75rem;
  margin-top: 0.15rem;
}

.dsk__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
  gap: 1rem;
}

.dsk__card {
  display: grid;
  gap: 0.75rem;
  padding: 1rem;
  border-radius: 1.2rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background:
    radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, rgba(52, 211, 153, 0.08) var(--gk), rgb(37 99 235 / 0.08)), transparent 55%),
    color-mix(in srgb, rgba(8, 12, 20, 0.62) var(--dk), rgb(255 255 255 / 0.62));
  animation: dsk-rise 0.45s ease both;
  animation-delay: calc(0.15s + var(--i, 0) * 0.05s);
}

.dsk__card-head {
  display: flex;
  align-items: center;
  gap: 0.7rem;
}

.dsk__card-who {
  display: grid;
  gap: 0.4rem;
  flex: 1;
  min-width: 0;
}

.dsk__thumbs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.4rem;
}

.dsk__mini {
  aspect-ratio: 16 / 9;
  border-radius: 0.4rem;
  background: rgb(var(--ink) / 0.08);
  position: relative;
  overflow: hidden;
}

.dsk__av::after,
.dsk__thumb::after,
.dsk__bar::after,
.dsk__mini::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    100deg,
    transparent 0%,
    rgb(var(--ink) / 0.07) 45%,
    color-mix(in srgb, rgba(110, 231, 183, 0.1) var(--gk), rgb(37 99 235 / 0.1)) 50%,
    rgb(var(--ink) / 0.07) 55%,
    transparent 100%
  );
  transform: translateX(-120%);
  animation: dsk-shine 1.35s ease-in-out infinite;
}

.dsk__row:nth-child(2) .dsk__av::after,
.dsk__row:nth-child(2) .dsk__thumb::after,
.dsk__row:nth-child(2) .dsk__bar::after,
.dsk__card:nth-child(2) .dsk__av::after,
.dsk__card:nth-child(2) .dsk__bar::after,
.dsk__card:nth-child(2) .dsk__mini::after {
  animation-delay: 0.08s;
}

.dsk__row:nth-child(3) .dsk__av::after,
.dsk__row:nth-child(3) .dsk__thumb::after,
.dsk__row:nth-child(3) .dsk__bar::after,
.dsk__card:nth-child(3) .dsk__av::after,
.dsk__card:nth-child(3) .dsk__bar::after,
.dsk__card:nth-child(3) .dsk__mini::after {
  animation-delay: 0.16s;
}

.dsk__row:nth-child(4) .dsk__av::after,
.dsk__row:nth-child(4) .dsk__thumb::after,
.dsk__row:nth-child(4) .dsk__bar::after {
  animation-delay: 0.24s;
}

@keyframes dsk-shine {
  to {
    transform: translateX(120%);
  }
}

@keyframes dsk-rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (max-width: 520px) {
  .dsk__row {
    grid-template-columns: 2.4rem minmax(0, 1fr) 4.8rem;
    gap: 0.65rem;
    padding: 0.7rem 0.75rem;
  }

  .dsk__thumb {
    width: 4.8rem;
    height: 2.85rem;
  }
}
</style>
