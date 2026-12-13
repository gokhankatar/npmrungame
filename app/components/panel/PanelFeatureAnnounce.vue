<script setup lang="ts">
import { useAppLocale } from "~/composables/useAppLocale";
import { useFeatureAnnouncements } from "~/composables/useFeatureAnnouncements";
import store from "~/store/store";

const { tx } = useAppLocale();
const router = useRouter();
const _store = store();
const { open, current, dismiss, maybeShow } = useFeatureAnnouncements();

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
        aria-label="Kapat"
        @click="dismiss"
      />
      <div
        class="feat-ann__card"
        :style="{ '--feat-accent': current.accent }"
      >
        <button
          type="button"
          class="feat-ann__close"
          :aria-label="tx('panel.announce.dismiss')"
          @click="dismiss"
        >
          <v-icon icon="mdi-close" size="18" />
        </button>

        <div class="feat-ann__icon" aria-hidden="true">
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
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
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
  background: rgb(4 8 16 / 0.72);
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
    #0c1220;
  box-shadow: 0 18px 48px rgb(0 0 0 / 0.45);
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
  background: rgb(255 255 255 / 0.06);
  color: #94a3b8;
  cursor: pointer;
}

.feat-ann__icon {
  display: grid;
  place-items: center;
  width: 3.25rem;
  height: 3.25rem;
  margin: 0.15rem auto 0.85rem;
  border-radius: 0.95rem;
  color: #c8f7c8;
  background: color-mix(in srgb, var(--feat-accent, #107c10) 22%, transparent);
  border: 1px solid color-mix(in srgb, var(--feat-accent, #107c10) 40%, transparent);
}

.feat-ann__eyebrow {
  margin: 0 0 0.35rem;
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in srgb, var(--feat-accent, #107c10) 75%, #e8eef7);
}

.feat-ann__title {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 800;
  color: #e8eef7;
  line-height: 1.25;
}

.feat-ann__body {
  margin: 0.55rem 0 0;
  white-space: pre-line;
  color: #94a3b8;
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
  color: #9ae69a;
}

.feat-ann__btn--text {
  background: transparent;
  color: #64748b;
  font-weight: 650;
}
</style>
