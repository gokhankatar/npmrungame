<script setup lang="ts">
import type { NuxtError } from "#app";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import store from "~/store/store";

const props = defineProps<{ error: NuxtError }>();

const { tx } = useAppLocale();
const _store = store();

const isNotFound = computed(() => Number(props.error?.statusCode) === 404);
const code = computed(() => Number(props.error?.statusCode) || 500);
const isLoggedIn = computed(() => Boolean(_store.user?.uid));

const title = computed(() =>
  isNotFound.value ? tx("error.notFound.title") : tx("error.generic.title")
);
const description = computed(() =>
  isNotFound.value
    ? tx("error.notFound.description")
    : tx("error.generic.description")
);

useHead({
  title: () => `${code.value} · npmrungame`,
});

function goHome() {
  clearError({ redirect: "/" });
}

function goPanel() {
  clearError({ redirect: "/dashboard" });
}

function goBack() {
  if (import.meta.client && window.history.length > 1) {
    clearError();
    window.history.back();
    return;
  }
  goHome();
}

const quickLinks = computed(() => [
  { to: "/top-9", label: tx("error.link.top9"), icon: "mdi-view-grid" },
  { to: "/rehber", label: tx("error.link.guides"), icon: "mdi-book-open-page-variant-outline" },
  { to: "/hakkimizda", label: tx("error.link.about"), icon: "mdi-information-outline" },
]);
</script>

<template>
  <div class="err" :class="{ 'err--soft': !isNotFound }">
    <div class="err__bg" aria-hidden="true">
      <CommonDailyBackdrop class="err__bg-img" />
      <div class="err__veil" />
      <div class="err__glow err__glow--a" />
      <div class="err__glow err__glow--b" />
      <div class="err__scan" />
    </div>

    <main class="err__main">
      <section class="err__stage" aria-labelledby="err-title">
        <div class="err__visual" aria-hidden="true">
          <span class="err__code">{{ code }}</span>
          <span class="err__ring err__ring--outer" />
          <span class="err__ring err__ring--inner" />
          <span class="err__pulse" />
        </div>

        <div class="err__copy">
          <p class="err__eyebrow">
            <span class="err__dot" aria-hidden="true" />
            {{ isNotFound ? tx("error.badge") : tx("error.badgeGeneric") }}
          </p>

          <h1 id="err-title" class="err__title">
            {{ title }}
          </h1>

          <p class="err__lead">
            {{ description }}
          </p>

          <p
            v-if="error.statusMessage && !isNotFound"
            class="err__detail"
          >
            {{ error.statusMessage }}
          </p>

          <div class="err__cta">
            <button type="button" class="err__btn err__btn--primary" @click="goHome">
              <v-icon icon="mdi-home-outline" size="20" />
              <span>{{ tx("error.home") }}</span>
            </button>

            <button
              v-if="isLoggedIn"
              type="button"
              class="err__btn err__btn--soft"
              @click="goPanel"
            >
              <v-icon icon="mdi-view-dashboard-outline" size="20" />
              <span>{{ tx("error.panel") }}</span>
            </button>

            <button type="button" class="err__btn err__btn--ghost" @click="goBack">
              <v-icon icon="mdi-arrow-left" size="18" />
              <span>{{ tx("error.back") }}</span>
            </button>
          </div>

          <nav v-if="isNotFound" class="err__quick" :aria-label="tx('error.quickLabel')">
            <button
              v-for="link in quickLinks"
              :key="link.to"
              type="button"
              class="err__chip"
              @click="clearError({ redirect: link.to })"
            >
              <v-icon :icon="link.icon" size="16" />
              {{ link.label }}
            </button>
          </nav>
        </div>
      </section>
    </main>

    <footer class="err__foot">
      <span>npmrungame</span>
      <span aria-hidden="true">·</span>
      <span>{{ code }}</span>
    </footer>
  </div>
</template>

<style scoped>
.err {
  --err-ink: color-mix(in oklab, #eef3f8 var(--tn), #0f172a);
  --err-muted: rgb(var(--ink) / 0.68);
  --err-accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  --err-accent-2: color-mix(in srgb, #10b981 var(--gk), var(--gb));
  --err-warm: #fbbf24;
  position: relative;
  box-sizing: border-box;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  color: var(--err-ink);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
  overflow: hidden;
}

.err__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
}

.err__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.06);
  filter: saturate(1.08) contrast(1.08) brightness(0.72);
  animation: err-bg-drift 22s ease-in-out infinite alternate;
}

.err__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      115deg,
      color-mix(in srgb, rgb(6 10 18 / 0.92) var(--dk), rgb(245 247 250 / 1)) 0%,
      color-mix(in srgb, rgb(6 10 18 / 0.78) var(--dk), rgb(245 247 250 / 0.88)) 42%,
      color-mix(in srgb, rgb(6 10 18 / 0.88) var(--dk), rgb(245 247 250 / 0.98)) 100%
    ),
    radial-gradient(
      ellipse 70% 55% at 78% 35%,
      color-mix(in srgb, rgb(16 185 129 / 0.22) var(--gk), rgb(37 99 235 / 0.22)),
      transparent 58%
    ),
    radial-gradient(
      ellipse 50% 40% at 12% 85%,
      rgb(251 191 36 / 0.1),
      transparent 55%
    );
}

.err__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(40px);
  opacity: 0.55;
}

.err__glow--a {
  width: min(42vw, 28rem);
  height: min(42vw, 28rem);
  right: 8%;
  top: 18%;
  background: color-mix(in srgb, rgb(52 211 153 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
  animation: err-glow 8s ease-in-out infinite;
}

.err__glow--b {
  width: min(34vw, 22rem);
  height: min(34vw, 22rem);
  left: 6%;
  bottom: 12%;
  background: rgb(56 189 248 / 0.16);
  animation: err-glow 10s ease-in-out infinite reverse;
}

.err__scan {
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    180deg,
    transparent 0 3px,
    rgb(var(--ink) / 0.015) 3px 4px
  );
  opacity: 0.35;
  mask-image: linear-gradient(180deg, transparent, #000 20%, #000 80%, transparent);
}

.err__main,
.err__foot {
  position: relative;
  z-index: 1;
}

.err__main {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  max-height: 100%;
  padding: 1.5rem 1.25rem 3.25rem;
  box-sizing: border-box;
}

.err__stage {
  width: min(920px, 100%);
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: clamp(1rem, 3vw, 1.75rem);
}

.err__visual {
  position: relative;
  display: grid;
  place-items: center;
  width: min(100%, 22rem);
  min-height: clamp(11rem, 32vw, 18rem);
  isolation: isolate;
  margin: 0 auto;
}

.err__code {
  position: relative;
  z-index: 2;
  font-size: clamp(6.5rem, 18vw, 11.5rem);
  font-weight: 950;
  line-height: 0.85;
  letter-spacing: -0.08em;
  background: linear-gradient(
    180deg,
    color-mix(in oklab, #fff var(--tn), #0f172a) 10%,
    color-mix(in oklab, rgb(185 246 202 / 0.92) var(--tk), rgb(11 18 32 / 1)) 48%,
    color-mix(in oklab, rgb(52 211 153 / 0.55) var(--gk), color-mix(in srgb, var(--gt) 75%, transparent)) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  text-shadow: 0 18px 50px color-mix(in srgb, rgb(16 185 129 / 0.18) var(--gk), rgb(37 99 235 / 0.18));
  animation: err-code-in 0.9s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.err__ring {
  position: absolute;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
  pointer-events: none;
}

.err__ring--outer {
  width: min(88%, 22rem);
  aspect-ratio: 1;
  animation: err-spin 28s linear infinite;
  border-style: dashed;
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.err__ring--inner {
  width: min(62%, 15rem);
  aspect-ratio: 1;
  border-color: rgb(251 191 36 / 0.28);
  animation: err-spin 18s linear infinite reverse;
}

.err__pulse {
  position: absolute;
  width: min(34%, 7.5rem);
  aspect-ratio: 1;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    color-mix(in srgb, rgb(52 211 153 / 0.35) var(--gk), rgb(37 99 235 / 0.35)),
    transparent 70%
  );
  animation: err-pulse 2.8s ease-in-out infinite;
}

.err__copy {
  width: 100%;
  max-width: 34rem;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  animation: err-copy-in 0.85s cubic-bezier(0.22, 1, 0.36, 1) 0.12s both;
}

.err__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgb(52 211 153 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.err__dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: var(--err-accent);
  box-shadow: 0 0 0 0 color-mix(in srgb, rgb(52 211 153 / 0.55) var(--gk), rgb(37 99 235 / 0.55));
  animation: err-dot 1.8s ease-out infinite;
}

.err__title {
  margin: 1rem 0 0;
  font-size: clamp(2rem, 4.6vw, 3.35rem);
  font-weight: 950;
  letter-spacing: -0.045em;
  line-height: 1.05;
  text-wrap: balance;
}

.err__lead {
  margin: 0.9rem 0 0;
  color: var(--err-muted);
  font-size: 1.02rem;
  line-height: 1.55;
  max-width: 30rem;
  text-wrap: pretty;
}

.err__detail {
  margin: 0.55rem 0 0;
  color: color-mix(in oklab, rgb(252 165 165 / 0.85) var(--tk), rgb(11 18 32 / 1));
  font-size: 0.82rem;
  word-break: break-word;
}

.err__cta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.55rem;
  margin-top: 1.55rem;
}

.err__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.75rem;
  padding: 0.65rem 1.1rem;
  border-radius: 0.9rem;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.9rem;
  font-weight: 800;
  cursor: pointer;
  transition:
    transform 0.18s ease,
    background 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease;
}

.err__btn:hover {
  transform: translateY(-1px);
}

.err__btn--primary {
  color: color-mix(in srgb, #062816 var(--gk), #fff);
  background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)), color-mix(in srgb, #34d399 var(--gk), var(--gb)) 55%, color-mix(in srgb, #10b981 var(--gk), var(--gb)));
  box-shadow:
    0 10px 28px color-mix(in srgb, rgb(16 185 129 / 0.28) var(--gk), rgb(37 99 235 / 0.28)),
    inset 0 1px 0 rgb(var(--ink) / 0.35);
}

.err__btn--primary:hover {
  box-shadow: 0 14px 34px color-mix(in srgb, rgb(16 185 129 / 0.38) var(--gk), rgb(37 99 235 / 0.38));
}

.err__btn--soft {
  color: color-mix(in oklab, #e8f4fc var(--tn), #0f172a);
  background: rgb(102 192 244 / 0.12);
  border-color: rgb(102 192 244 / 0.32);
}

.err__btn--ghost {
  color: color-mix(in oklab, rgb(238 243 248 / 0.88) var(--tn), rgb(11 18 32 / 1));
  background: rgb(var(--ink) / 0.04);
  border-color: rgb(var(--ink) / 0.12);
}

.err__btn--ghost:hover,
.err__btn--soft:hover {
  background: rgb(var(--ink) / 0.08);
}

.err__quick {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  margin-top: 1.35rem;
}

.err__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.04);
  color: color-mix(in oklab, rgb(238 243 248 / 0.82) var(--tn), rgb(11 18 32 / 1));
  font: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background 0.15s ease,
    color 0.15s ease;
}

.err__chip:hover {
  border-color: color-mix(in srgb, rgb(52 211 153 / 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgb(52 211 153 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.err__foot {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  display: flex;
  justify-content: center;
  gap: 0.45rem;
  padding: 0 1.25rem 1.4rem;
  color: color-mix(in oklab, rgb(238 243 248 / 0.38) var(--tn), rgb(11 18 32 / 0.58));
  font-size: 0.78rem;
  font-weight: 650;
  pointer-events: none;
}

@keyframes err-bg-drift {
  from {
    transform: scale(1.06) translate3d(0, 0, 0);
  }
  to {
    transform: scale(1.1) translate3d(-1.2%, 0.8%, 0);
  }
}

@keyframes err-glow {
  0%,
  100% {
    transform: translate3d(0, 0, 0) scale(1);
    opacity: 0.45;
  }
  50% {
    transform: translate3d(2%, -3%, 0) scale(1.08);
    opacity: 0.7;
  }
}

@keyframes err-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes err-pulse {
  0%,
  100% {
    transform: scale(0.92);
    opacity: 0.45;
  }
  50% {
    transform: scale(1.12);
    opacity: 0.85;
  }
}

@keyframes err-dot {
  0% {
    box-shadow: 0 0 0 0 rgb(52 211 153 / 0.5);
  }
  70% {
    box-shadow: 0 0 0 0.55rem rgb(52 211 153 / 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgb(52 211 153 / 0);
  }
}

@keyframes err-code-in {
  from {
    opacity: 0;
    transform: translateY(18px) scale(0.96);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes err-copy-in {
  from {
    opacity: 0;
    transform: translateY(16px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (min-width: 900px) {
  .err__stage {
    flex-direction: row;
    flex-wrap: nowrap;
    text-align: left;
    align-items: center;
    justify-content: center;
    gap: clamp(1.75rem, 4vw, 3rem);
  }

  .err__copy {
    align-items: flex-start;
    text-align: left;
  }

  .err__cta,
  .err__quick {
    justify-content: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .err__bg-img,
  .err__glow,
  .err__ring,
  .err__pulse,
  .err__dot,
  .err__code,
  .err__copy {
    animation: none !important;
  }
}
</style>
