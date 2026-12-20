<script setup lang="ts">
/**
 * Premium rozet kartı: kademe malzemesi (bronz → platin, zümrüt, holografik),
 * fareyle 3B eğilme + parıltı, kademe noktaları, sıradaki kademe ilerlemesi, nadirlik.
 */
import {
  badgeDesc,
  badgeMaterial,
  isSingle,
  thresholdLabel,
  TIER_NAMES,
  TIER_NAMES_EN,
  type BadgeDef,
  type BadgeEntry,
} from "~/utils/badges/badges";

const props = withDefaults(
  defineProps<{
    def: BadgeDef;
    entry?: BadgeEntry | null;
    rarity?: number | null;
    /** Etkileşimsiz (dialog içi büyük gösterim) */
    still?: boolean;
  }>(),
  { entry: null, rarity: null, still: false }
);
const emit = defineEmits<{ open: [] }>();

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const t = computed(() => Math.max(0, Number(props.entry?.t) || 0));
const v = computed(() => Math.max(0, Number(props.entry?.v) || 0));
const mat = computed(() => badgeMaterial(props.def, t.value));
const locked = computed(() => t.value <= 0);
const maxed = computed(() => t.value >= props.def.tiers.length);
const single = computed(() => isSingle(props.def));

const name = computed(() => (en.value ? props.def.nameEn : props.def.name));
const tierName = computed(() => {
  if (locked.value) return en.value ? "Locked" : "Kilitli";
  if (props.def.special) return en.value ? "Special" : "Özel";
  if (single.value) return en.value ? "Earned" : "Kazanıldı";
  return (en.value ? TIER_NAMES_EN : TIER_NAMES)[t.value];
});

/** Sıradaki kademe (maksimumdaysa son kademe) */
const nextIdx = computed(() => Math.min(t.value, props.def.tiers.length - 1));
const desc = computed(() => badgeDesc(props.def, nextIdx.value, en.value));
const target = computed(() => props.def.tiers[nextIdx.value] ?? 1);
const prevTarget = computed(() => (t.value > 0 && !maxed.value ? props.def.tiers[t.value - 1] ?? 0 : 0));
const pct = computed(() => {
  if (maxed.value) return 100;
  const span = target.value - prevTarget.value;
  return span > 0 ? Math.max(0, Math.min(100, ((v.value - prevTarget.value) / span) * 100)) : 0;
});
const showProgress = computed(() => !props.def.tierLabels && props.def.metric !== "founder");
const fmt = (n: number) => new Intl.NumberFormat(en.value ? "en-US" : "tr-TR").format(Math.round(n));
const unit = computed(() => (en.value ? props.def.unitEn : props.def.unit) || "");
const progressText = computed(() => {
  if (maxed.value) return en.value ? "Max tier reached" : "En üst kademe";
  if (unit.value === "₺") return `₺${fmt(v.value)} / ₺${fmt(target.value)}`;
  return `${fmt(v.value)} / ${fmt(target.value)} ${unit.value}`.trim();
});
const rarityText = computed(() => {
  if (props.rarity == null || locked.value) return "";
  const r = props.rarity;
  const s = r < 1 ? r.toFixed(1) : String(Math.round(r));
  return en.value ? `${s}% of players` : `Oyuncuların %${s}'i`;
});
const earnedText = computed(() => {
  const at = Number(props.entry?.tAt || 0);
  if (!at || locked.value) return "";
  return new Date(at).toLocaleDateString(en.value ? "en-GB" : "tr-TR", { day: "numeric", month: "short", year: "numeric" });
});

/* 3B eğilme */
const el = ref<HTMLElement | null>(null);
const tilt = reactive({ rx: 0, ry: 0, mx: 50, my: 30, on: false });
let raf = 0;
function onMove(e: PointerEvent) {
  if (props.still || e.pointerType === "touch") return;
  const r = el.value?.getBoundingClientRect();
  if (!r) return;
  const x = (e.clientX - r.left) / r.width;
  const y = (e.clientY - r.top) / r.height;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(() => {
    tilt.ry = (x - 0.5) * 16;
    tilt.rx = (0.5 - y) * 14;
    tilt.mx = x * 100;
    tilt.my = y * 100;
    tilt.on = true;
  });
}
function onLeave() {
  cancelAnimationFrame(raf);
  Object.assign(tilt, { rx: 0, ry: 0, mx: 50, my: 30, on: false });
}
onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>

<template>
  <button
    ref="el"
    type="button"
    class="bcard"
    :class="{ 'bcard--locked': locked, 'bcard--on': tilt.on, 'bcard--still': still }"
    :data-mat="mat"
    :style="{
      '--rx': `${tilt.rx}deg`,
      '--ry': `${tilt.ry}deg`,
      '--mx': `${tilt.mx}%`,
      '--my': `${tilt.my}%`,
    }"
    :aria-label="`${name} — ${tierName}`"
    @pointermove="onMove"
    @pointerleave="onLeave"
    @click="emit('open')"
  >
    <span class="bcard__glow" aria-hidden="true" />
    <span class="bcard__holo" aria-hidden="true" />
    <span class="bcard__shine" aria-hidden="true" />

    <span class="bcard__medal" aria-hidden="true">
      <span class="bcard__medal-face">
        <v-icon :icon="def.icon" size="42" class="bcard__medal-ico" />
      </span>
      <span v-if="locked" class="bcard__lock">
        <v-icon icon="mdi-lock" size="14" />
      </span>
    </span>

    <span v-if="!single" class="bcard__pips" aria-hidden="true">
      <span v-for="i in def.tiers.length" :key="i" class="bcard__pip" :class="{ 'bcard__pip--on': i <= t }" />
    </span>

    <strong class="bcard__name">{{ name }}</strong>
    <span class="bcard__tier">{{ tierName }}<template v-if="!single && !locked"> · {{ t }}/{{ def.tiers.length }}</template></span>

    <span class="bcard__desc">
      <template v-if="maxed && !single">{{ en ? "All tiers complete" : "Tüm kademeler tamam" }}</template>
      <template v-else-if="def.tierLabels && !maxed">{{ en ? "Next" : "Sıradaki" }}: {{ thresholdLabel(def, nextIdx, en) }}</template>
      <template v-else>{{ desc }}</template>
    </span>

    <span v-if="showProgress && !(single && !locked)" class="bcard__prog">
      <span class="bcard__bar"><span class="bcard__fill" :style="{ width: `${pct}%` }" /></span>
      <small>{{ progressText }}</small>
    </span>

    <span class="bcard__foot">
      <span v-if="rarityText" class="bcard__rare">
        <v-icon icon="mdi-account-group-outline" size="13" />
        {{ rarityText }}
      </span>
      <span v-if="earnedText" class="bcard__date">{{ earnedText }}</span>
    </span>
  </button>
</template>

<style scoped>
.bcard {
  --c1: #94a3b8;
  --c2: #475569;
  --tint: rgb(148 163 184 / 0.16);
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
  min-height: 300px;
  padding: 1.35rem 1rem 1rem;
  border-radius: 1.25rem;
  border: 1px solid color-mix(in srgb, var(--c1) 38%, transparent);
  background:
    radial-gradient(120% 70% at 50% 0%, var(--tint), transparent 62%),
    linear-gradient(180deg, color-mix(in srgb, #121a2a var(--dk), #fff) 0%, color-mix(in srgb, #0a0f1a var(--dk), #fff) 100%);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font: inherit;
  text-align: center;
  cursor: pointer;
  overflow: hidden;
  transform: perspective(900px) rotateX(var(--rx)) rotateY(var(--ry));
  transform-style: preserve-3d;
  transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1), box-shadow 0.35s ease, border-color 0.35s ease;
  box-shadow: 0 10px 30px rgb(0 0 0 / calc(0.35 * var(--sh))), inset 0 1px 0 rgb(var(--ink) / 0.06);
}

.bcard--on {
  transition: transform 0.08s linear, box-shadow 0.35s ease;
  box-shadow: 0 22px 50px rgb(0 0 0 / calc(0.45 * var(--sh))), 0 0 0 1px color-mix(in srgb, var(--c1) 50%, transparent),
    0 0 40px color-mix(in srgb, var(--c1) 22%, transparent);
}

.bcard:focus-visible {
  outline: 2px solid var(--c1);
  outline-offset: 3px;
}

/* malzemeler */
.bcard[data-mat="bronze"] { --c1: #e0915a; --c2: #7a3e1d; --tint: rgb(224 145 90 / 0.22); }
.bcard[data-mat="silver"] { --c1: color-mix(in oklab, #cfd8e3 var(--tn), #0f172a); --c2: #6b7785; --tint: rgb(var(--ink) / 0.18); }
.bcard[data-mat="gold"] { --c1: #f6c443; --c2: #9a640c; --tint: rgb(246 196 67 / 0.24); }
.bcard[data-mat="platinum"] { --c1: #a5e6ff; --c2: #6366f1; --tint: rgb(165 230 255 / 0.22); }
.bcard[data-mat="emerald"] { --c1: color-mix(in srgb, #34d399 var(--gk), var(--gb)); --c2: color-mix(in srgb, #047857 var(--gk), var(--gb)); --tint: color-mix(in srgb, rgb(52 211 153 / 0.2) var(--gk), rgb(37 99 235 / 0.2)); }
.bcard[data-mat="holo"] { --c1: #f0abfc; --c2: #7c3aed; --tint: rgb(240 171 252 / 0.22); }
.bcard[data-mat="locked"] { --c1: #475569; --c2: color-mix(in srgb, #1e293b var(--dk), #fff); --tint: rgb(71 85 105 / 0.12); }

.bcard__glow {
  position: absolute;
  inset: -40% -20% auto;
  height: 70%;
  z-index: -1;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--c1) 35%, transparent), transparent);
  filter: blur(18px);
  opacity: 0.55;
  animation: bcard-breathe 4.5s ease-in-out infinite;
}

.bcard--locked .bcard__glow {
  opacity: 0.15;
  animation: none;
}

.bcard__shine {
  position: absolute;
  inset: 0;
  z-index: 2;
  pointer-events: none;
  background: radial-gradient(
    circle at var(--mx) var(--my),
    rgb(var(--ink) / 0.18),
    transparent 45%
  );
  opacity: 0;
  transition: opacity 0.3s ease;
}

.bcard--on .bcard__shine {
  opacity: 1;
}

/* holografik katman: platin + özel */
.bcard__holo {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  opacity: 0;
  background:
    repeating-linear-gradient(
      115deg,
      rgb(255 0 128 / 0.5) 0%,
      rgb(255 200 0 / 0.5) 8%,
      rgb(0 255 170 / 0.5) 16%,
      rgb(0 170 255 / 0.5) 24%,
      rgb(170 80 255 / 0.5) 32%,
      rgb(255 0 128 / 0.5) 40%
    );
  background-size: 300% 300%;
  background-position: var(--mx) var(--my);
  mix-blend-mode: color-dodge;
  transition: opacity 0.3s ease;
}

.bcard[data-mat="platinum"] .bcard__holo,
.bcard[data-mat="holo"] .bcard__holo {
  opacity: 0.12;
  animation: bcard-holo 8s linear infinite;
}

.bcard--on[data-mat="platinum"] .bcard__holo,
.bcard--on[data-mat="holo"] .bcard__holo {
  opacity: 0.3;
  animation: none;
}

/* madalya */
.bcard__medal {
  position: relative;
  display: grid;
  place-items: center;
  width: 96px;
  height: 104px;
  margin-bottom: 0.4rem;
  transform: translateZ(40px);
  filter: drop-shadow(0 10px 18px rgb(0 0 0 / 0.5)) drop-shadow(0 0 14px color-mix(in srgb, var(--c1) 35%, transparent));
}

.bcard__medal::before {
  content: "";
  position: absolute;
  inset: 0;
  clip-path: polygon(50% 0, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%);
  background: linear-gradient(160deg, color-mix(in srgb, var(--c1) 85%, #fff), var(--c2));
}

.bcard__medal-face {
  position: relative;
  display: grid;
  place-items: center;
  width: 82px;
  height: 90px;
  clip-path: polygon(50% 0, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%);
  background:
    linear-gradient(155deg, rgb(255 255 255 / 0.5), transparent 40%),
    linear-gradient(160deg, var(--c1), var(--c2));
}

.bcard[data-mat="holo"] .bcard__medal-face,
.bcard[data-mat="holo"] .bcard__medal::before {
  background: conic-gradient(from 0deg, #ff8fd8, #ffd36e, #7cf3c4, #7cc7ff, #b18cff, #ff8fd8);
  animation: bcard-hue 7s linear infinite;
}

.bcard__medal-ico {
  color: color-mix(in srgb, var(--c2) 75%, #000) !important;
  filter: drop-shadow(0 1px 0 rgb(255 255 255 / 0.35));
}

.bcard--locked .bcard__medal-ico {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220) !important;
}

.bcard__lock {
  position: absolute;
  right: 6px;
  bottom: 8px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 999px;
  background: color-mix(in srgb, #0f172a var(--dk), #fff);
  border: 1px solid #334155;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.bcard__pips {
  display: flex;
  gap: 0.3rem;
  transform: translateZ(25px);
}

.bcard__pip {
  width: 18px;
  height: 4px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
}

.bcard__pip--on {
  background: linear-gradient(90deg, var(--c1), color-mix(in srgb, var(--c1) 60%, #fff));
  box-shadow: 0 0 8px color-mix(in srgb, var(--c1) 60%, transparent);
}

.bcard__name {
  margin-top: 0.2rem;
  font-size: 1.05rem;
  font-weight: 900;
  letter-spacing: 0.01em;
  transform: translateZ(30px);
}

.bcard__tier {
  font-size: 0.7rem;
  font-weight: 850;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklab, var(--c1) var(--tk), #0b1220);
}

.bcard--locked .bcard__tier {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.bcard__desc {
  min-height: 2.4em;
  font-size: 0.8rem;
  line-height: 1.35;
  color: color-mix(in oklab, rgb(203 213 225 / 0.85) var(--tn), rgb(11 18 32 / 1));
}

.bcard__prog {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  width: 100%;
  margin-top: auto;
}

.bcard__bar {
  height: 6px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.bcard__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--c2), var(--c1));
  box-shadow: 0 0 10px color-mix(in srgb, var(--c1) 50%, transparent);
  transition: width 0.8s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.bcard--locked .bcard__fill {
  background: linear-gradient(90deg, #334155, #64748b);
  box-shadow: none;
}

.bcard__prog small {
  font-size: 0.7rem;
  font-weight: 700;
  color: color-mix(in oklab, rgb(148 163 184 / 0.95) var(--tk), rgb(11 18 32 / 1));
}

.bcard__foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
  width: 100%;
  min-height: 1rem;
  margin-top: 0.4rem;
  font-size: 0.68rem;
  color: color-mix(in oklab, rgb(148 163 184 / 0.9) var(--tk), rgb(11 18 32 / 1));
}

.bcard__rare {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-weight: 700;
}

.bcard__date {
  margin-left: auto;
}

.bcard--locked .bcard__name {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.bcard--still {
  cursor: default;
}

@keyframes bcard-breathe {
  0%, 100% { opacity: 0.45; transform: scale(1); }
  50% { opacity: 0.7; transform: scale(1.06); }
}

@keyframes bcard-holo {
  from { background-position: 0% 50%; }
  to { background-position: 300% 50%; }
}

@keyframes bcard-hue {
  to { filter: hue-rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .bcard,
  .bcard--on {
    transform: none;
  }
  .bcard__glow,
  .bcard__holo,
  .bcard[data-mat="holo"] .bcard__medal-face,
  .bcard[data-mat="holo"] .bcard__medal::before {
    animation: none;
  }
}
</style>
