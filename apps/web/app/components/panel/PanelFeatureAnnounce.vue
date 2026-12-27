<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useFeatureAnnouncements } from "~/composables/site/useFeatureAnnouncements";
import store from "~/store/store";

const { tx } = useAppLocale();
const router = useRouter();
const _store = store();
const { open, current, dismiss, maybeShow } = useFeatureAnnouncements();

/* ---- Kendiliğinden kapanma: dokunulmazsa süre dolunca kapanır, üzerine gelince durur ---- */
const AUTO_TICK = 100;
const left = ref(0);
const paused = ref(false);
let autoTimer: ReturnType<typeof setInterval> | null = null;

const autoTotal = computed(() => current.value?.autoCloseMs || 0);
const autoSeconds = computed(() => Math.ceil(left.value / 1000));

function stopAuto() {
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = null;
}

watch(
  () => (open.value && current.value ? current.value.id : ""),
  (id) => {
    stopAuto();
    paused.value = false;
    if (!id || !autoTotal.value) return;
    left.value = autoTotal.value;
    autoTimer = setInterval(() => {
      if (paused.value) return;
      left.value -= AUTO_TICK;
      if (left.value <= 0) {
        stopAuto();
        dismiss();
      }
    }, AUTO_TICK);
  }
);

let timer: ReturnType<typeof setTimeout> | null = null;

function schedule() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    void maybeShow();
  }, 900);
}

watch(
  () => String(_store.user?.uid || ""),
  (uid) => {
    if (uid) schedule();
    else {
      open.value = false;
      current.value = null;
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  if (timer) clearTimeout(timer);
  stopAuto();
});

function onPrimary() {
  const to = current.value?.ctaTo;
  dismiss();
  if (to) router.push(to);
}

function onSecondary() {
  const to = current.value?.secondaryTo;
  dismiss();
  if (to) router.push(to);
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && current"
      class="feat-ann"
      role="dialog"
      aria-modal="true"
      aria-labelledby="feat-ann-title"
    >
      <button
        type="button"
        class="feat-ann__backdrop"
        :aria-label="tt('Kapat')"
        @click="dismiss"
      />
      <div
        class="feat-ann__card"
        :class="{ 'feat-ann__card--hero': current.art || current.steps?.length }"
        :style="{ '--feat-accent': current.accent }"
        @mouseenter="paused = true"
        @mouseleave="paused = false"
        @focusin="paused = true"
        @focusout="paused = false"
      >
        <div v-if="current.art || current.steps?.length" class="feat-ann__glow" aria-hidden="true" />
        <button
          v-if="!current.autoCloseMs"
          type="button"
          class="feat-ann__close"
          :aria-label="tx('panel.announce.dismiss')"
          @click="dismiss"
        >
          <v-icon icon="mdi-close" size="18" />
        </button>

        <!-- 3D illüstrasyon: Microsoft Fluent Emoji (MIT lisansı) -->
        <div v-if="current.art === 'relax'" class="feat-art" aria-hidden="true">
          <img src="/media/announce/cool.png" alt="" class="feat-art__face" width="112" height="112" />
          <img src="/media/announce/game.png" alt="" class="feat-art__pad" width="84" height="84" />
          <img src="/media/announce/sparkles.png" alt="" class="feat-art__spark" width="40" height="40" />
        </div>
        <div v-else-if="current.art === 'fit'" class="feat-fit" aria-hidden="true">
          <svg viewBox="0 0 120 120">
            <circle cx="60" cy="60" r="52" />
            <circle class="fill" cx="60" cy="60" r="52" pathLength="100" />
          </svg>
          <img src="/media/announce/game.png" alt="" width="84" height="84" />
          <img src="/media/announce/sparkles.png" alt="" class="spark" width="36" height="36" />
        </div>
        <div v-else-if="current.art === 'youtube'" class="feat-yt" aria-hidden="true">
          <div class="feat-yt__screen">
            <span class="feat-yt__play">
              <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
            </span>
            <div class="feat-yt__bar">
              <span class="feat-yt__progress" />
              <i class="feat-yt__tick" style="left: 24%; animation-delay: 0.55s" />
              <i class="feat-yt__tick" style="left: 46%; animation-delay: 1s" />
              <i class="feat-yt__tick" style="left: 68%; animation-delay: 1.45s" />
              <i class="feat-yt__tick" style="left: 86%; animation-delay: 1.9s" />
            </div>
          </div>
          <img
            src="/media/announce/sparkles.png"
            alt=""
            class="feat-yt__spark"
            width="40"
            height="40"
          />
        </div>
        <div v-else class="feat-ann__icon" aria-hidden="true">
          <v-icon :icon="current.icon" size="28" />
        </div>

        <p class="feat-ann__eyebrow">{{ tx("panel.announce.badge") }}</p>
        <h2 id="feat-ann-title" class="feat-ann__title">
          {{ current.title }}
        </h2>
        <p
          class="feat-ann__body"
          :class="{ 'feat-ann__body--list': current.body.includes('\n') }"
        >
          {{ current.body }}
        </p>

        <ul v-if="current.steps?.length" class="feat-ann__steps">
          <li
            v-for="(st, i) in current.steps"
            :key="i"
            class="feat-ann__step"
            :style="{ animationDelay: `${0.15 + i * 0.12}s` }"
          >
            <span class="feat-ann__step-icon">
              <v-icon :icon="st.icon" size="18" />
            </span>
            <span>{{ st.text }}</span>
          </li>
        </ul>

        <div class="feat-ann__actions">
          <button
            type="button"
            class="feat-ann__btn feat-ann__btn--primary"
            @click="onPrimary"
          >
            {{ current.ctaLabel }}
          </button>
          <button
            v-if="current.secondaryLabel"
            type="button"
            class="feat-ann__btn feat-ann__btn--ghost"
            @click="onSecondary"
          >
            {{ current.secondaryLabel }}
          </button>
          <button
            type="button"
            class="feat-ann__btn feat-ann__btn--text"
            @click="dismiss"
          >
            {{ tx("panel.announce.later") }}
          </button>
        </div>

        <div v-if="autoTotal" class="feat-ann__auto" :class="{ 'feat-ann__auto--paused': paused }">
          <div class="feat-ann__auto-track" role="presentation">
            <span
              :key="current.id"
              class="feat-ann__auto-fill"
              :style="{ animationDuration: `${autoTotal}ms`, animationPlayState: paused ? 'paused' : 'running' }"
            />
          </div>
          <span class="feat-ann__auto-text">
            <v-icon :icon="paused ? 'mdi-pause' : 'mdi-timer-sand'" size="12" />
            {{ tx("panel.announce.autoClose").replace("{n}", String(autoSeconds)) }}
          </span>
        </div>
      </div>
    </div>

  </Teleport>
</template>

<style scoped>
.feat-fit { position: relative; display: grid; place-items: center; width: 9rem; height: 9rem; margin: 0 auto 0.75rem; }
.feat-fit > * { grid-area: 1 / 1; }
.feat-fit svg { width: 100%; transform: rotate(-90deg); }
.feat-fit circle { fill: none; stroke: color-mix(in oklab, rgb(148 163 184 / 0.2) var(--tk), rgb(11 18 32 / 0.4)); stroke-width: 8; }
.feat-fit .fill { stroke: var(--feat-accent); stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 9; filter: drop-shadow(0 0 6px var(--feat-accent)); animation: feat-fit-fill 1.6s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.feat-fit img { animation: feat-fit-float 3.4s ease-in-out infinite; }
.feat-fit .spark { position: absolute; top: 0.4rem; right: 0.2rem; animation-delay: -1.4s; }
@keyframes feat-fit-fill { from { stroke-dashoffset: 100; } }
@keyframes feat-fit-float { 50% { transform: translateY(-6px) rotate(-5deg); } }
@media (prefers-reduced-motion: reduce) { .feat-fit * { animation: none; } }

/* YouTube: oto-bölüm sahnesi — kırmızı oynat + çubukta beliren bölüm işaretleri */
.feat-yt { position: relative; display: grid; place-items: center; width: 11rem; height: 7rem; margin: 0 auto 0.7rem; }
.feat-yt__screen {
  position: relative;
  display: grid;
  place-items: center;
  width: 11rem;
  height: 6.1rem;
  border-radius: 0.85rem;
  background: linear-gradient(158deg, #232a38, #0a0e16);
  border: 1px solid rgb(255 255 255 / 0.09);
  box-shadow: 0 14px 30px rgb(0 0 0 / calc(0.5 * var(--sh)));
  overflow: hidden;
}
.feat-yt__play {
  display: grid;
  place-items: center;
  width: 2.7rem;
  height: 2.7rem;
  border-radius: 999px;
  background: var(--feat-accent);
  animation: feat-yt-pulse 2.1s ease-out infinite;
}
.feat-yt__play svg { width: 1.3rem; height: 1.3rem; fill: #fff; margin-left: 2px; }
@keyframes feat-yt-pulse {
  0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--feat-accent) 55%, transparent); transform: scale(1); }
  70% { box-shadow: 0 0 0 13px transparent; transform: scale(1.05); }
  100% { box-shadow: 0 0 0 0 transparent; transform: scale(1); }
}
.feat-yt__bar {
  position: absolute;
  left: 0.55rem;
  right: 0.55rem;
  bottom: 0.55rem;
  height: 5px;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.18);
}
.feat-yt__progress {
  position: absolute;
  inset: 0;
  width: 0;
  border-radius: inherit;
  background: var(--feat-accent);
  box-shadow: 0 0 6px var(--feat-accent);
  animation: feat-yt-fill 3.4s cubic-bezier(0.3, 0.7, 0.3, 1) infinite;
}
@keyframes feat-yt-fill { 0% { width: 0; } 68%, 100% { width: 100%; } }
.feat-yt__tick {
  position: absolute;
  top: 50%;
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 0 6px var(--feat-accent);
  transform: translate(-50%, -50%) scale(0);
  opacity: 0;
  animation: feat-yt-tick 3.4s ease-out infinite;
}
@keyframes feat-yt-tick {
  0%, 8% { transform: translate(-50%, -50%) scale(0); opacity: 0; }
  20% { transform: translate(-50%, -50%) scale(1.35); opacity: 1; }
  30%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
.feat-yt__spark {
  position: absolute;
  top: -0.2rem;
  right: 0.1rem;
  object-fit: contain;
  filter: drop-shadow(0 6px 12px rgb(0 0 0 / 0.4));
  animation: feat-spark 2.2s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) { .feat-yt * { animation: none; } .feat-yt__progress { width: 100%; } .feat-yt__tick { opacity: 1; transform: translate(-50%, -50%) scale(1); } }

.feat-ann {
  position: fixed;
  inset: 0;
  z-index: 12000;
  display: grid;
  place-items: center;
  padding: 1rem;
}

.feat-ann__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: color-mix(in srgb, rgb(4 8 16 / 0.72) var(--dk), rgb(255 255 255 / 0.72));
  backdrop-filter: blur(4px);
  cursor: pointer;
}

.feat-ann__card {
  position: relative;
  z-index: 1;
  width: min(100%, 26rem);
  padding: 1.35rem 1.25rem 1.2rem;
  border-radius: 1.15rem;
  border: 1px solid color-mix(in srgb, var(--feat-accent, #107c10) 35%, transparent);
  background:
    linear-gradient(
      160deg,
      color-mix(in srgb, var(--feat-accent, #107c10) 18%, transparent),
      transparent 48%
    ),
    color-mix(in srgb, #0c1220 var(--dk), #fff);
  box-shadow: 0 18px 48px rgb(0 0 0 / calc(0.45 * var(--sh)));
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
  text-align: center;
  animation: feat-in 0.28s ease-out;
}

@keyframes feat-in {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.feat-ann__close {
  position: absolute;
  top: 0.65rem;
  right: 0.65rem;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.06);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  cursor: pointer;
}

.feat-ann__icon {
  display: grid;
  place-items: center;
  width: 3.25rem;
  height: 3.25rem;
  margin: 0.15rem auto 0.85rem;
  border-radius: 0.95rem;
  color: color-mix(in oklab, #c8f7c8 var(--ck), #386f3b);
  background: color-mix(in srgb, var(--feat-accent, #107c10) 22%, transparent);
  border: 1px solid color-mix(in srgb, var(--feat-accent, #107c10) 40%, transparent);
}

.feat-ann__eyebrow {
  margin: 0 0 0.35rem;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--feat-accent, #107c10) 75%, color-mix(in oklab, #e8eef7 var(--tn), #0f172a));
}

.feat-ann__title {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 800;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  line-height: 1.25;
}

.feat-ann__body {
  margin: 0.55rem 0 0;
  white-space: pre-line;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.9rem;
  line-height: 1.45;
}

.feat-ann__body--list {
  text-align: left;
  line-height: 1.6;
}

.feat-ann__actions {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-top: 1.15rem;
}

.feat-ann__btn {
  min-height: 2.45rem;
  padding: 0.5rem 1rem;
  border-radius: 0.75rem;
  border: 1px solid transparent;
  font-size: 0.88rem;
  font-weight: 750;
  cursor: pointer;
}

.feat-ann__btn--primary {
  background: var(--feat-accent, #107c10);
  color: #fff;
}

.feat-ann__btn--ghost {
  background: transparent;
  border-color: color-mix(in srgb, var(--feat-accent, #107c10) 40%, transparent);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.feat-ann__card--hero {
  width: min(100%, 28rem);
  overflow: hidden;
  padding-top: 1.6rem;
}
.feat-ann__glow {
  position: absolute;
  top: -40%;
  left: 50%;
  width: 22rem;
  height: 14rem;
  transform: translateX(-50%);
  background: radial-gradient(closest-side, color-mix(in srgb, var(--feat-accent) 35%, transparent), transparent);
  filter: blur(10px);
  pointer-events: none;
  animation: feat-glow 4s ease-in-out infinite alternate;
}
@keyframes feat-glow {
  from { opacity: 0.55; transform: translateX(-50%) scale(0.95); }
  to { opacity: 1; transform: translateX(-50%) scale(1.05); }
}
.feat-ann__card--hero > *:not(.feat-ann__glow) {
  position: relative;
}
.feat-ann__card--hero .feat-ann__close {
  position: absolute;
}
.feat-ann__card--hero .feat-ann__icon {
  width: 3.75rem;
  height: 3.75rem;
  border-radius: 1.1rem;
  animation: feat-bob 2.6s ease-in-out infinite;
}
@keyframes feat-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}
.feat-ann__card--hero .feat-ann__title {
  font-size: 1.35rem;
}
.feat-art {
  position: relative;
  width: 10rem;
  height: 8.4rem;
  margin: -0.4rem auto 0.6rem;
}
.feat-art img {
  position: absolute;
  object-fit: contain;
  filter: drop-shadow(0 10px 18px rgb(0 0 0 / 0.45));
}
.feat-art__face {
  left: 50%;
  top: 0;
  width: 7rem;
  height: 7rem;
  margin-left: -3.5rem;
  animation: feat-float 3.2s ease-in-out infinite;
}
.feat-art__pad {
  right: 0.1rem;
  bottom: 0;
  width: 5.25rem;
  height: 5.25rem;
  transform: rotate(-14deg);
  animation: feat-pad 2.8s ease-in-out infinite;
}
.feat-art__spark {
  left: 0.2rem;
  top: 0.4rem;
  width: 2.5rem;
  height: 2.5rem;
  animation: feat-spark 2.2s ease-in-out infinite;
}
@keyframes feat-float {
  0%, 100% { transform: translateY(0) rotate(-3deg); }
  50% { transform: translateY(-6px) rotate(3deg); }
}
@keyframes feat-pad {
  0%, 100% { transform: translateY(0) rotate(-14deg); }
  50% { transform: translateY(-4px) rotate(-8deg); }
}
@keyframes feat-spark {
  0%, 100% { transform: scale(0.85); opacity: 0.7; }
  50% { transform: scale(1.1); opacity: 1; }
}

.feat-ann__steps {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin: 1rem 0 0;
  padding: 0;
  list-style: none;
  text-align: left;
}
.feat-ann__step {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.55rem 0.7rem;
  border-radius: 0.8rem;
  background: rgb(var(--ink) / 0.04);
  border: 1px solid rgb(var(--ink) / 0.06);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.84rem;
  line-height: 1.35;
  opacity: 0;
  animation: feat-step 0.4s ease-out forwards;
}
@keyframes feat-step {
  from { opacity: 0; transform: translateX(-8px); }
  to { opacity: 1; transform: none; }
}
.feat-ann__step-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 2rem;
  height: 2rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, var(--feat-accent) 18%, transparent);
  color: var(--feat-accent);
}
.feat-ann__auto {
  margin-top: 0.9rem;
}
.feat-ann__auto-track {
  height: 4px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}
.feat-ann__auto-fill {
  display: block;
  width: 100%;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--feat-accent), color-mix(in srgb, var(--feat-accent) 55%, #fff));
  transform-origin: left center;
  /* Tek akıcı animasyon (adım adım değil); üzerine gelince duraklar */
  animation-name: feat-auto-drain;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
  will-change: transform;
}
@keyframes feat-auto-drain {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
.feat-ann__auto-text {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.4rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.7rem;
  font-weight: 600;
}
.feat-ann__auto--paused .feat-ann__auto-fill {
  opacity: 0.5;
}
@media (prefers-reduced-motion: reduce) {
  .feat-ann__glow,
  .feat-ann__card--hero .feat-ann__icon,
  .feat-art img { animation: none; }
  .feat-ann__step { animation: none; opacity: 1; }
}

.feat-ann__btn--text {
  background: transparent;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-weight: 650;
}
</style>
