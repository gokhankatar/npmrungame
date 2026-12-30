<script setup lang="ts">
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const platforms = [
  { icon: "mdi-steam", label: "Steam" },
  { icon: "mdi-microsoft-xbox", label: "Xbox" },
  { icon: "mdi-sony-playstation", label: "PSN" },
  { icon: EPIC_GAMES_ICON, label: "Epic" },
  { icon: "mdi-nintendo-switch", label: "Switch" },
];

const outputs = [
  { icon: "mdi-trophy-outline", label: tt("Başarımlar") },
  { icon: "mdi-clock-outline", label: tt("Saat & seviye") },
  { icon: "mdi-card-account-details-outline", label: tt("Oyuncu kartı") },
];

const chipX = [10, 30, 50, 70, 90];
const outX = [17, 50, 83];
</script>

<template>
  <div class="flow" aria-hidden="true">
    <svg
      class="flow__lines"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
    >
      <!-- platform → hub -->
      <path
        v-for="(x, i) in chipX"
        :key="`a-${x}`"
        class="flow__line"
        :style="{ '--d': `${i * 0.15}s` }"
        :d="`M ${x} 15 C ${x} 24, 50 22, 50 31`"
      />
      <!-- hub → çıktılar -->
      <path
        v-for="(x, i) in outX"
        :key="`b-${x}`"
        class="flow__line flow__line--out"
        :style="{ '--d': `${0.6 + i * 0.15}s` }"
        :d="`M 50 49 C 50 55, ${x} 54, ${x} 61`"
      />
      <!-- çıktılar → karşılaştırma -->
      <path
        v-for="(x, i) in outX"
        :key="`c-${x}`"
        class="flow__line flow__line--out"
        :style="{ '--d': `${1 + i * 0.15}s` }"
        :d="`M ${x} 71 L ${x} 79`"
      />
    </svg>

    <div
      v-for="(p, i) in platforms"
      :key="p.label"
      class="flow__chip"
      :style="{ left: `${chipX[i]}%`, '--i': i }"
    >
      <v-icon :icon="p.icon" size="24" />
      <span>{{ p.label }}</span>
    </div>

    <div class="flow__hub">
      <span class="flow__ring flow__ring--1" />
      <span class="flow__ring flow__ring--2" />
      <img
        src="/media/brand/oyuntakip-logo.png"
        alt=""
        class="flow__logo"
        width="64"
        height="64"
      />
    </div>
    <span class="flow__tag flow__tag--hub">npmrungame</span>

    <div
      v-for="(o, i) in outputs"
      :key="o.label"
      class="flow__out"
      :style="{ left: `${outX[i]}%`, '--i': i }"
    >
      <v-icon :icon="o.icon" size="24" />
      <span>{{ o.label }}</span>
    </div>

    <div class="flow__compare">
      <div class="flow__row">
        <div class="flow__row-head">
          <span class="flow__who">{{ tt("Sen") }}</span>
          <span class="flow__stats">
            <b>{{ tt("1.240 saat") }}</b>
            <i class="flow__dot" />
            <v-icon icon="mdi-trophy" size="12" />
            <b>{{ tt("3.450 başarım") }}</b>
          </span>
        </div>
        <span class="flow__bar"><i class="flow__fill flow__fill--me" /></span>
      </div>
      <div class="flow__row">
        <div class="flow__row-head">
          <span class="flow__who">{{ tt("Diğer oyuncular") }}</span>
          <span class="flow__stats">
            <b>{{ tt("860 saat") }}</b>
            <i class="flow__dot" />
            <v-icon icon="mdi-trophy" size="12" />
            <b>{{ tt("2.100 başarım") }}</b>
          </span>
        </div>
        <span class="flow__bar"><i class="flow__fill flow__fill--vs" /></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.flow {
  position: relative;
  width: 100%;
  max-width: 440px;
  aspect-ratio: 400 / 590;
  margin-inline: auto;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: ui-monospace, "JetBrains Mono", Menlo, Consolas, monospace;
  animation: flow-in 0.8s ease 0.35s both;
}

.flow__lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.flow__line {
  fill: none;
  stroke: color-mix(in oklab, rgb(52 211 153 / 0.75) var(--gk), color-mix(in srgb, var(--gt) 95%, transparent));
  stroke-width: 1.6;
  stroke-dasharray: 5 5;
  vector-effect: non-scaling-stroke;
  animation: flow-dash 1.1s linear infinite;
  animation-delay: var(--d, 0s);
}

.flow__line--out {
  stroke: color-mix(in oklab, rgb(110 231 183 / 0.85) var(--gk), color-mix(in srgb, var(--gt) 100%, transparent));
}

.flow__chip,
.flow__out {
  position: absolute;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  padding: 0.4rem 0.5rem;
  border-radius: 0.6rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgb(18 24 34 / 0.82) var(--dk), rgb(255 255 255 / 0.82));
  backdrop-filter: blur(8px);
  font-size: 0.74rem;
  font-weight: 600;
  white-space: nowrap;
  animation:
    flow-pop 0.55s cubic-bezier(0.2, 0.9, 0.3, 1.2) both,
    flow-float 5s ease-in-out infinite;
  animation-delay:
    calc(0.5s + var(--i) * 0.1s),
    calc(1.2s + var(--i) * 0.35s);
}

.flow__chip {
  top: 9%;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 3.9rem;
  padding: 0.55rem 0.5rem;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}

.flow__chip span {
  color: color-mix(in oklab, rgb(232 238 247 / 0.78) var(--tn), rgb(11 18 32 / 0.98));
  font-size: 0.7rem;
}

.flow__out {
  top: 66%;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 5.4rem;
  padding: 0.5rem 0.55rem;
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  animation-delay:
    calc(1.1s + var(--i) * 0.12s),
    calc(1.8s + var(--i) * 0.3s);
}

.flow__out span {
  color: color-mix(in oklab, rgb(232 238 247 / 0.85) var(--tn), rgb(11 18 32 / 1));
  font-size: 0.7rem;
}

.flow__hub {
  position: absolute;
  left: 50%;
  top: 40%;
  width: 26%;
  aspect-ratio: 1;
  transform: translate(-50%, -50%);
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: color-mix(in srgb, rgb(14 20 30 / 0.95) var(--dk), rgb(255 255 255 / 0.95));
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.45) var(--gk), rgb(37 99 235 / 0.45));
  box-shadow: 0 0 32px color-mix(in srgb, rgb(52 211 153 / 0.25) var(--gk), rgb(37 99 235 / 0.25));
  animation: flow-pop 0.6s cubic-bezier(0.2, 0.9, 0.3, 1.2) 0.3s both;
}

.flow__logo {
  width: 70%;
  height: 70%;
  border-radius: 50%;
  object-fit: cover;
}

.flow__ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, rgb(52 211 153 / 0.55) var(--gk), rgb(37 99 235 / 0.55));
  animation: flow-ring 2.8s ease-out infinite;
}

.flow__ring--2 {
  animation-delay: 1.4s;
}

.flow__tag {
  position: absolute;
  left: 50%;
  translate: -50% 0;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgb(18 24 34 / 0.9) var(--dk), rgb(255 255 255 / 0.9));
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}

.flow__tag--hub {
  top: 50.5%;
  animation: flow-in 0.6s ease 0.9s both;
}

.flow__compare {
  position: absolute;
  left: 4%;
  right: 4%;
  top: 80%;
  display: grid;
  gap: 0.7rem;
  padding: 0.8rem 0.8rem 0.85rem;
  border-radius: 0.9rem;
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.3) var(--gk), rgb(37 99 235 / 0.3));
  background: color-mix(in srgb, rgb(14 20 30 / 0.85) var(--dk), rgb(255 255 255 / 0.85));
  box-shadow: 0 0 0 4px color-mix(in srgb, rgb(52 211 153 / 0.05) var(--gk), rgb(37 99 235 / 0.05));
  animation: flow-in 0.7s ease 1.3s both;
}

.flow__row {
  display: grid;
  gap: 0.3rem;
  font-size: 0.72rem;
}

.flow__row-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.flow__stats {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  white-space: nowrap;
}

.flow__stats .v-icon {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.flow__dot {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: rgb(232 238 247 / 0.4);
}

.flow__who {
  color: color-mix(in oklab, rgb(232 238 247 / 0.7) var(--tn), rgb(11 18 32 / 0.9));
}

.flow__row b {
  font-weight: 700;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.flow__bar {
  height: 0.42rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.flow__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  transform-origin: left;
  animation: flow-grow 1.4s cubic-bezier(0.2, 0.8, 0.2, 1) 1.9s both;
}

.flow__fill--me {
  width: 92%;
  background: linear-gradient(90deg, color-mix(in srgb, #10b981 var(--gk), var(--gb)), color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)));
}

.flow__fill--vs {
  width: 64%;
  background: linear-gradient(90deg, #475569, #94a3b8);
  animation-delay: 2.1s;
}

@keyframes flow-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes flow-pop {
  from {
    opacity: 0;
    scale: 0.6;
  }
  to {
    opacity: 1;
    scale: 1;
  }
}

@keyframes flow-float {
  0%,
  100% {
    translate: 0 0;
  }
  50% {
    translate: 0 -3px;
  }
}

@keyframes flow-dash {
  to {
    stroke-dashoffset: -20;
  }
}

@keyframes flow-ring {
  0% {
    transform: scale(1);
    opacity: 0.7;
  }
  100% {
    transform: scale(1.9);
    opacity: 0;
  }
}

@keyframes flow-grow {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

@media (max-width: 420px) {
  .flow__chip {
    min-width: 3.1rem;
    padding: 0.4rem 0.25rem;
  }

  .flow__out {
    min-width: 4.4rem;
    padding: 0.4rem 0.3rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .flow,
  .flow__chip,
  .flow__out,
  .flow__hub,
  .flow__tag,
  .flow__compare,
  .flow__fill,
  .flow__line,
  .flow__ring {
    animation: none !important;
  }

  .flow__ring {
    display: none;
  }
}
</style>
