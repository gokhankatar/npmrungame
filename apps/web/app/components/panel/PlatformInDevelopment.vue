<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";

defineProps<{
  title: string;
  icon: string;
}>();

const { tx } = useAppLocale();
</script>

<template>
  <div class="pwip">
    <header class="pwip__head">
      <PanelPageTitle :text="title" />
    </header>

    <section class="pwip-card" aria-live="polite">
      <div class="pwip-card__glow" aria-hidden="true" />
      <div class="pwip-card__grid" aria-hidden="true" />

      <div class="pwip-card__badge">
        <span class="pwip-card__dot" aria-hidden="true" />
        {{ tx("panel.wip.badge") }}
      </div>

      <!-- Dönen çarklar + konsol -->
      <div class="pwip-stage" aria-hidden="true">
        <v-icon icon="mdi-cog" class="pwip-gear pwip-gear--big" size="64" />
        <v-icon icon="mdi-cog" class="pwip-gear pwip-gear--mid" size="40" />
        <v-icon icon="mdi-cog" class="pwip-gear pwip-gear--small" size="26" />

        <div class="pwip-console">
          <v-icon :icon="icon" size="54" />
        </div>

        <i class="pwip-spark pwip-spark--a" />
        <i class="pwip-spark pwip-spark--b" />
        <i class="pwip-spark pwip-spark--c" />
      </div>

      <h2 class="pwip-card__title">{{ tx("panel.wip.title") }}</h2>
      <p class="pwip-card__lead">{{ tx("panel.wip.lead") }}</p>

      <div
        class="pwip-bar"
        role="progressbar"
        :aria-label="tx('panel.wip.title')"
      >
        <i class="pwip-bar__fill" />
      </div>

      <p class="pwip-card__foot">
        <v-icon icon="mdi-hammer-wrench" size="16" />
        {{ tx("panel.wip.foot") }}
        <span class="pwip-dots" aria-hidden="true"><i /><i /><i /></span>
      </p>
    </section>
  </div>
</template>

<style scoped>
.pwip {
  width: 100%;
  max-width: 920px;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
}

.pwip-card {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 22px;
  padding: 2rem 1.6rem 1.9rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.1));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, 0 18px 40px rgb(0 0 0 / 0.22));
  text-align: center;
}

.pwip-card__glow {
  position: absolute;
  inset: -25% auto auto 50%;
  width: min(80%, 520px);
  height: 260px;
  transform: translateX(-50%);
  border-radius: 50%;
  filter: blur(48px);
  opacity: 0.5;
  z-index: 0;
  pointer-events: none;
  background: radial-gradient(
    circle at 35% 50%,
    rgba(255, 60, 40, 0.75),
    transparent 60%
  ),
  radial-gradient(circle at 65% 50%, rgba(0, 195, 227, 0.75), transparent 60%);
  animation: pwip-glow 6s ease-in-out infinite alternate;
}

.pwip-card__grid {
  position: absolute;
  inset: 0;
  z-index: 0;
  opacity: 0.22;
  background-image:
    linear-gradient(rgb(var(--ink) / 0.04) 1px, transparent 1px),
    linear-gradient(90deg, rgb(var(--ink) / 0.04) 1px, transparent 1px);
  background-size: 28px 28px;
  mask-image: radial-gradient(ellipse at center, #000 20%, transparent 75%);
  pointer-events: none;
}

.pwip-card__badge {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.8rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklab, #ffb4a8 var(--ck), #92473d);
  background: rgba(255, 60, 40, 0.12);
  border: 1px solid rgba(255, 60, 40, 0.35);
}

.pwip-card__dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
  background: #ff3c28;
  box-shadow: 0 0 0 0 rgba(255, 60, 40, 0.6);
  animation: pwip-pulse 1.6s ease-out infinite;
}

/* Sahne */
.pwip-stage {
  position: relative;
  z-index: 1;
  width: 220px;
  height: 150px;
  margin: 1.3rem auto 0.9rem;
}

.pwip-console {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 96px;
  height: 96px;
  display: grid;
  place-items: center;
  transform: translate(-50%, -50%);
  border-radius: 26px;
  color: #fff;
  background: linear-gradient(
    90deg,
    #00c3e3 0%,
    #00c3e3 22%,
    color-mix(in srgb, #1b1f2a var(--dk), #fff) 22%,
    color-mix(in srgb, #1b1f2a var(--dk), #fff) 78%,
    #ff3c28 78%,
    #ff3c28 100%
  );
  border: 1px solid rgb(var(--ink) / 0.16);
  box-shadow:
    0 14px 30px rgb(0 0 0 / calc(0.35 * var(--sh))),
    0 0 28px rgba(0, 195, 227, 0.25),
    0 0 28px rgba(255, 60, 40, 0.2);
  animation: pwip-float 3.2s ease-in-out infinite;
}

.pwip-gear {
  position: absolute;
  color: var(--panel-muted, #94a3b8);
  opacity: 0.85;
}

.pwip-gear--big {
  left: 2px;
  top: 4px;
  color: color-mix(in oklab, #00c3e3 var(--ck), #0f6c7e);
  animation: pwip-spin 7s linear infinite;
}

.pwip-gear--mid {
  right: 6px;
  top: 0;
  color: color-mix(in oklab, #ff5a48 var(--ck), #ac281d);
  animation: pwip-spin 5s linear infinite reverse;
}

.pwip-gear--small {
  right: 28px;
  bottom: 2px;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  animation: pwip-spin 3.4s linear infinite;
}

.pwip-spark {
  position: absolute;
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #fff;
  opacity: 0;
  animation: pwip-spark 2.6s ease-in-out infinite;
}

.pwip-spark--a {
  left: 22%;
  bottom: 14%;
  background: #00c3e3;
}

.pwip-spark--b {
  right: 18%;
  bottom: 30%;
  background: #ff5a48;
  animation-delay: 0.9s;
}

.pwip-spark--c {
  left: 48%;
  top: 2%;
  animation-delay: 1.6s;
}

.pwip-card__title {
  position: relative;
  z-index: 1;
  margin: 0;
  font-size: clamp(1.3rem, 2.4vw, 1.7rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--panel-text, #e8eef7);
}

.pwip-card__lead {
  position: relative;
  z-index: 1;
  margin: 0.55rem auto 0;
  max-width: 34rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.95rem;
  line-height: 1.5;
}

.pwip-bar {
  position: relative;
  z-index: 1;
  width: min(100%, 22rem);
  height: 0.5rem;
  margin: 1.35rem auto 0;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
}

.pwip-bar__fill {
  position: absolute;
  inset: 0 auto 0 0;
  width: 45%;
  border-radius: 999px;
  background: linear-gradient(90deg, #00c3e3, #ff3c28);
  animation: pwip-bar 2.4s ease-in-out infinite;
}

.pwip-card__foot {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.95rem 0 0;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

.pwip-dots {
  display: inline-flex;
  gap: 0.18rem;
  margin-left: 0.1rem;
}

.pwip-dots i {
  width: 4px;
  height: 4px;
  border-radius: 999px;
  background: currentColor;
  animation: pwip-dot 1.2s ease-in-out infinite;
}

.pwip-dots i:nth-child(2) {
  animation-delay: 0.18s;
}

.pwip-dots i:nth-child(3) {
  animation-delay: 0.36s;
}

.panel-shell[data-theme="light"] .pwip-card__title {
  color: #0f172a;
}

.panel-shell[data-theme="light"] .pwip-card__badge {
  color: #b91c1c;
}

@keyframes pwip-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes pwip-float {
  0%,
  100% {
    transform: translate(-50%, -50%);
  }
  50% {
    transform: translate(-50%, calc(-50% - 7px));
  }
}

@keyframes pwip-pulse {
  70% {
    box-shadow: 0 0 0 8px rgba(255, 60, 40, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(255, 60, 40, 0);
  }
}

@keyframes pwip-glow {
  to {
    transform: translateX(-50%) scale(1.12);
    opacity: 0.7;
  }
}

@keyframes pwip-bar {
  0% {
    left: -45%;
  }
  100% {
    left: 100%;
  }
}

@keyframes pwip-spark {
  0%,
  100% {
    opacity: 0;
    transform: translateY(0) scale(0.6);
  }
  50% {
    opacity: 1;
    transform: translateY(-12px) scale(1.2);
  }
}

@keyframes pwip-dot {
  0%,
  100% {
    opacity: 0.25;
  }
  50% {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pwip-card *,
  .pwip-card__glow {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}
</style>
