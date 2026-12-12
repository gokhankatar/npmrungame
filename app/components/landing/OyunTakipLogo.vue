<script setup lang="ts">
withDefaults(
  defineProps<{
    /** Kumanda ikonunun boyutu (px) */
    iconSize?: number;
    /** Altta küçük slogan */
    tagline?: boolean;
  }>(),
  { iconSize: 84, tagline: true }
);
</script>

<template>
  <div class="otl">
    <svg
      class="otl__icon"
      :width="iconSize"
      :height="iconSize * 0.72"
      viewBox="0 0 120 86"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="otl-arc" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#10b981" stop-opacity="0" />
          <stop offset="0.5" stop-color="#6ee7b7" />
          <stop offset="1" stop-color="#10b981" stop-opacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M18 14 C44 -2 76 -2 102 14"
        stroke="url(#otl-arc)"
        stroke-width="4"
        stroke-linecap="round"
      />
      <path
        d="M32 24 H88 C101 24 109 35 113 55 C116 69 109 78 101 76 C95 74 91 66 85 62 H35 C29 66 25 74 19 76 C11 78 4 69 7 55 C11 35 19 24 32 24 Z"
        stroke="#fff"
        stroke-width="4.5"
        stroke-linejoin="round"
      />
      <path
        d="M34 38 V54 M26 46 H42"
        stroke="#fff"
        stroke-width="4.5"
        stroke-linecap="round"
      />
      <circle cx="84" cy="38" r="4.2" stroke="#fff" stroke-width="3.2" />
      <circle cx="94" cy="47" r="4.2" stroke="#34d399" stroke-width="3.2" />
    </svg>
    <div class="otl__word">
      <span class="otl__oyun">Oyun</span><span class="otl__takip">Takip</span>
    </div>
    <p v-if="tagline" class="otl__tag">Oyunlarını takip et</p>
  </div>
</template>

<style scoped>
.otl {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.15rem;
  filter: drop-shadow(0 0 22px rgb(52 211 153 / 0.35));
}

.otl__word {
  font-size: clamp(2.2rem, 6vw, 3.6rem);
  font-weight: 900;
  font-style: italic;
  letter-spacing: -0.05em;
  line-height: 1;
}

.otl__oyun {
  color: #fff;
}

.otl__takip {
  background: linear-gradient(180deg, #a7f3d0, #10b981);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.otl__tag {
  margin: 0.35rem 0 0;
  padding-top: 0.35rem;
  min-width: 14rem;
  text-align: center;
  border-top: 1px solid rgb(52 211 153 / 0.45);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.22em;
  text-transform: uppercase;
  color: rgb(232 238 247 / 0.8);
}
</style>
