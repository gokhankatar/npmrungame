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
          <h2 id="cc-title" class="cc__title">Çerez tercihin</h2>
          <p id="cc-text" class="cc__text">
            Siteyi geliştirmek için Google Analytics ile anonim ziyaret
            istatistikleri toplamak istiyoruz. Reddedersen hiçbir analitik
            verisi gönderilmez. Detaylar:
            <NuxtLink to="/cerez-politikasi">çerez politikası</NuxtLink>.
          </p>
        </div>
        <div class="cc__actions">
          <button type="button" class="cc__btn" @click="consent.decline()">
            Reddet
          </button>
          <button
            type="button"
            class="cc__btn cc__btn--primary"
            @click="consent.accept()"
          >
            Kabul et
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
  background: rgba(10, 16, 28, 0.94);
  color: #e8eef7;
  backdrop-filter: blur(14px);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45);
}
.cc__icon {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 0.8rem;
  color: #69f0ae;
  background: rgba(105, 240, 174, 0.12);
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
  color: #b4c0d2;
}
.cc__text a {
  color: #69f0ae;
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
  color: #e8eef7;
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
  background: #69f0ae;
  color: #052e1a;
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
