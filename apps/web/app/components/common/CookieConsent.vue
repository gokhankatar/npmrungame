<script setup lang="ts">
import { useCookieConsent } from "~/composables/ui/useCookieConsent";

const consent = useCookieConsent();
onMounted(() => consent.load());
</script>

<template>
  <ClientOnly>
    <Transition name="cc">
      <aside
        v-if="consent.showBanner.value"
        class="cc"
        role="dialog"
        aria-labelledby="cc-title"
        aria-describedby="cc-text"
      >
        <div class="cc__icon" aria-hidden="true">
          <v-icon icon="mdi-cookie-outline" size="22" />
        </div>
        <div class="cc__body">
          <h2 id="cc-title" class="cc__title">{{ tt("Çerez tercihin") }}</h2>
          <p id="cc-text" class="cc__text">
            {{ tt("Siteyi geliştirmek için Google Analytics ile anonim ziyaret istatistikleri toplamak istiyoruz. Reddedersen hiçbir analitik verisi gönderilmez. Detaylar:") }}
            <NuxtLink to="/cerez-politikasi">{{ tt("çerez politikası") }}</NuxtLink>.
          </p>
        </div>
        <div class="cc__actions">
          <button type="button" class="cc__btn" @click="consent.decline()">
            {{ tt("Reddet") }}
          </button>
          <button
            type="button"
            class="cc__btn cc__btn--primary"
            @click="consent.accept()"
          >
            {{ tt("Kabul et") }}
          </button>
        </div>
      </aside>
    </Transition>
  </ClientOnly>
</template>

<style scoped>
.cc {
  position: fixed;
  left: 1rem;
  bottom: 1rem;
  z-index: 2500;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.75rem 0.85rem;
  align-items: start;
  width: min(26rem, calc(100vw - 2rem));
  padding: 1rem 1.05rem;
  border-radius: 1.1rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: color-mix(in srgb, rgba(10, 16, 28, 0.94) var(--dk), rgb(255 255 255 / 0.94));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  backdrop-filter: blur(14px);
  box-shadow: 0 18px 50px rgb(0 0 0 / calc(0.45 * var(--sh)));
}
.cc__icon {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 0.8rem;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}
.cc__title {
  margin: 0 0 0.25rem;
  font-size: 0.98rem;
  font-weight: 800;
}
.cc__text {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.5;
  color: color-mix(in oklab, #b4c0d2 var(--tk), #0b1220);
}
.cc__text a {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  text-decoration: underline;
  text-underline-offset: 2px;
}
.cc__actions {
  grid-column: 1 / -1;
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}
.cc__btn {
  padding: 0.5rem 1.1rem;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.35);
  background: transparent;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.cc__btn:hover {
  background: rgba(148, 163, 184, 0.14);
}
.cc__btn--primary {
  border-color: transparent;
  background: color-mix(in srgb, #69f0ae var(--gk), var(--gb));
  color: color-mix(in srgb, #052e1a var(--gk), #fff);
}
.cc__btn--primary:hover {
  background: #86f7bd;
}

.cc-enter-active,
.cc-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.cc-enter-from,
.cc-leave-to {
  opacity: 0;
  transform: translateY(12px);
}

@media (max-width: 520px) {
  .cc {
    left: 0.5rem;
    right: 0.5rem;
    bottom: 0.5rem;
    width: auto;
  }
}
</style>
