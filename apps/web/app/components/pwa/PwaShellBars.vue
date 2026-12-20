<script setup lang="ts">
import { desktopApp } from "~/utils/desktop/desktopApp";

const { $pwa } = useNuxtApp();

const dismissedInstall = useState("pwa-install-dismissed", () => false);

const showInstall = computed(
  () =>
    !desktopApp() &&
    !!$pwa?.showInstallPrompt &&
    !$pwa?.isPWAInstalled &&
    !dismissedInstall.value
);

const showUpdate = computed(() => !!$pwa?.needRefresh);
const showOfflineReady = computed(() => !desktopApp() && !!$pwa?.offlineReady);

function dismissInstall() {
  dismissedInstall.value = true;
  $pwa?.cancelInstall?.();
}

async function installApp() {
  await $pwa?.install?.();
}

async function reloadApp() {
  await $pwa?.updateServiceWorker?.(true);
}

async function closeOfflineReady() {
  await $pwa?.cancelPrompt?.();
}
</script>

<template>
  <ClientOnly>
    <div class="pwa-bars" aria-live="polite">
      <div v-if="showUpdate" class="pwa-bar pwa-bar--update" role="status">
        <div class="pwa-bar__copy">
          <strong>{{ tt("Yeni sürüm hazır") }}</strong>
          <span>{{ tt("Güncellemek için yenile.") }}</span>
        </div>
        <div class="pwa-bar__actions">
          <button type="button" class="pwa-bar__btn" @click="$pwa?.cancelPrompt?.()">
            {{ tt("Sonra") }}
          </button>
          <button
            type="button"
            class="pwa-bar__btn pwa-bar__btn--primary"
            @click="reloadApp"
          >
            {{ tt("Yenile") }}
          </button>
        </div>
      </div>

      <div
        v-else-if="showInstall"
        class="pwa-bar pwa-bar--install"
        role="dialog"
        :aria-label="tt('Uygulamayı yükle')"
      >
        <img
          src="/pwa/icon-192.png"
          alt=""
          class="pwa-bar__icon"
          width="40"
          height="40"
        />
        <div class="pwa-bar__copy">
          <strong>{{ tt("npmrungame’i yükle") }}</strong>
          <span>{{ tt("Ana ekrana ekle — uygulama gibi aç.") }}</span>
        </div>
        <div class="pwa-bar__actions">
          <button type="button" class="pwa-bar__btn" @click="dismissInstall">
            {{ tt("Kapat") }}
          </button>
          <button
            type="button"
            class="pwa-bar__btn pwa-bar__btn--primary"
            @click="installApp"
          >
            {{ tt("Yükle") }}
          </button>
        </div>
      </div>

      <div
        v-else-if="showOfflineReady"
        class="pwa-bar pwa-bar--ready"
        role="status"
      >
        <div class="pwa-bar__copy">
          <strong>{{ tt("Çevrimdışı hazır") }}</strong>
          <span>{{ tt("Temel arayüz önbelleğe alındı.") }}</span>
        </div>
        <button type="button" class="pwa-bar__btn" @click="closeOfflineReady">
          {{ tt("Tamam") }}
        </button>
      </div>
    </div>
  </ClientOnly>
</template>

<style scoped>
.pwa-bars {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 120;
  display: grid;
  gap: 0.5rem;
  padding: 0.75rem
    max(0.75rem, env(safe-area-inset-right, 0px))
    max(0.75rem, env(safe-area-inset-bottom, 0px))
    max(0.75rem, env(safe-area-inset-left, 0px));
  pointer-events: none;
}

.pwa-bar {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding: 0.85rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.94) var(--dk), rgb(255 255 255 / 0.94));
  backdrop-filter: blur(12px);
  box-shadow: 0 12px 36px rgb(0 0 0 / calc(0.45 * var(--sh)));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-family: Montserrat, system-ui, sans-serif;
}

.pwa-bar__icon {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.65rem;
  object-fit: cover;
  flex-shrink: 0;
}

.pwa-bar__copy {
  display: grid;
  gap: 0.1rem;
  flex: 1;
  min-width: 10rem;
}

.pwa-bar__copy strong {
  font-size: 0.9rem;
  font-weight: 850;
}

.pwa-bar__copy span {
  font-size: 0.78rem;
  font-weight: 600;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.68) var(--tn), rgb(11 18 32 / 0.88));
}

.pwa-bar__actions {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-left: auto;
}

.pwa-bar__btn {
  min-height: 2.15rem;
  padding: 0 0.85rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.14);
  background: transparent;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.88) var(--tn), rgb(11 18 32 / 1));
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
}

.pwa-bar__btn--primary {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

.pwa-bar__btn:hover {
  border-color: rgb(var(--ink) / 0.28);
}
</style>
