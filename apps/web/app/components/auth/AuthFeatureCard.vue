<script setup lang="ts">
/** Giriş ekranında sırayla dönen tek küçük kart: uygulama ne veriyor? Sayılar temsilîdir. */
import { useAppLocale } from "~/composables/ui/useAppLocale";

const { tx } = useAppLocale();
const CARDS = [
  { key: "value", icon: "mdi-wallet-outline" },
  { key: "ach", icon: "mdi-trophy-outline" },
  { key: "rank", icon: "mdi-podium-gold" },
  { key: "friend", icon: "mdi-account-group-outline" },
] as const;

/** Süreyi aktif çizginin dolma animasyonu tutar: dolunca sıradaki karta geçilir. Hareket azaltma açıksa elle gezilir */
const at = ref(0);
const next = () => (at.value = (at.value + 1) % CARDS.length);
</script>

<template>
  <div class="afc">
    <div class="afc__stage">
      <div v-for="(c, i) in CARDS" :key="c.key" class="afc__card" :class="{ 'afc__card--on': i === at }" :aria-hidden="i !== at">
        <span class="afc__ico" aria-hidden="true"><v-icon :icon="c.icon" size="26" /></span>
        <span class="afc__copy">
          <span class="afc__label">{{ tx(`auth.card.${c.key}.label`) }}</span>
          <strong>{{ tx(`auth.card.${c.key}.main`) }}</strong>
          <span class="afc__text">{{ tx(`auth.card.${c.key}.text`) }}</span>
        </span>
      </div>
    </div>
    <div class="afc__dots">
      <button
        v-for="(c, i) in CARDS"
        :key="c.key"
        type="button"
        :class="{ on: i === at }"
        :aria-label="tx(`auth.card.${c.key}.label`)"
        :aria-current="i === at"
        @click="at = i"
      >
        <span><i v-if="i === at" @animationend="next" /></span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.afc {
  max-width: 27rem;
}
/* Kartlar üst üste durur: en uzununun yüksekliği sabit kalır, sayfa zıplamaz */
.afc__stage {
  display: grid;
}
.afc__card {
  grid-area: 1 / 1;
  display: flex;
  align-items: center;
  gap: 1.1rem;
  padding: 1.2rem 1.35rem;
  border-radius: 1.2rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgb(2 6 23 / 0.62) var(--dk), rgb(255 255 255 / 0.82));
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  opacity: 0;
  visibility: hidden;
  transform: translateY(10px);
  transition: opacity 0.22s ease, transform 0.22s ease, visibility 0s 0.22s;
}
.afc__card--on {
  opacity: 1;
  visibility: visible;
  transform: none;
  /* Önceki kart tamamen gidince gelsin, yazılar üst üste binmesin */
  transition: opacity 0.35s ease 0.22s, transform 0.35s ease 0.22s;
}
.afc__ico {
  display: grid;
  flex: none;
  place-items: center;
  width: 3.4rem;
  height: 3.4rem;
  border-radius: 1rem;
  background: color-mix(in srgb, rgb(52 211 153 / 0.14) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.afc__copy {
  display: grid;
  gap: 0.15rem;
  min-width: 0;
}
.afc__label,
.afc__text {
  font-size: 0.82rem;
  line-height: 1.4;
  color: color-mix(in oklab, rgb(203 213 225) var(--tn), #0b1220);
}
.afc__copy strong {
  font-size: 1.6rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  line-height: 1.15;
}
.afc__dots {
  display: flex;
  margin: 0.45rem 0 0 -0.25rem;
}
/* Çizgi ince, basma alanı büyük */
.afc__dots button {
  padding: 0.6rem 0.25rem;
  border: 0;
  background: none;
  cursor: pointer;
}
.afc__dots span {
  display: block;
  width: 0.6rem;
  height: 0.28rem;
  overflow: hidden;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.28);
  transition: width 0.3s ease;
}
.afc__dots .on span {
  width: 3rem;
}
.afc__dots i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  transform-origin: left;
  animation: afc-fill 4.5s linear both;
}
.afc:hover .afc__dots i {
  animation-play-state: paused;
}
@keyframes afc-fill {
  from {
    transform: scaleX(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .afc__dots i {
    animation: none;
  }
}
</style>
