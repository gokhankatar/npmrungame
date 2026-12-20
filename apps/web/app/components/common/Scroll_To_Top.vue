<template>
  <transition name="scroll-fade">
    <button
      v-if="showScrollBtn"
      type="button"
      class="scroll-top-btn"
      :aria-label="tt('Yukarı çık')"
      @click="scrollToTop"
    >
      <svg
        class="scroll-icon"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.25"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M12 19V5M5 12l7-7 7 7" />
      </svg>
    </button>
  </transition>
</template>

<script setup lang="ts">
import { scrollToTop } from "~/composables/core/basicFunc";

const showScrollBtn = ref(false);
const route = useRoute();

/** Mesaj ekranında composer/gönder ile üst üste binmesin */
const hideOnMessages = computed(() =>
  String(route.path || "").includes("/dashboard/messages")
);

function onScroll() {
  if (hideOnMessages.value) {
    showScrollBtn.value = false;
    return;
  }
  showScrollBtn.value = window.scrollY > 450;
}

onMounted(() => {
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
});

onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
});

watch(
  () => route.path,
  () => onScroll()
);
</script>

<style scoped>
.scroll-top-btn {
  position: fixed;
  z-index: 40;
  right: 1.1rem;
  bottom: 1.5rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.35rem;
  height: 2.35rem;
  padding: 0;
  border: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.55) var(--gk), rgb(37 99 235 / 0.55));
  border-radius: 999px;
  cursor: pointer;
  color: color-mix(in srgb, #07140f var(--gk), #fff);
  background: color-mix(in srgb, #69f0ae var(--gk), var(--gb));
  box-shadow: 0 6px 18px rgb(0 0 0 / calc(0.28 * var(--sh)));
  transition:
    background 0.18s ease,
    transform 0.18s ease,
    box-shadow 0.18s ease;
}

.scroll-top-btn:hover {
  transform: translateY(-2px);
  background: #8ff7c2;
}

.scroll-top-btn:active {
  transform: translateY(0);
}

.panel-shell[data-theme="light"] .scroll-top-btn {
  color: #ffffff;
  background: #2563eb;
  border-color: #1e40af;
  box-shadow: 0 6px 16px rgb(15 23 42 / 0.16);
}

.panel-shell[data-theme="light"] .scroll-top-btn:hover {
  background: #2563eb;
}

.scroll-icon {
  width: 1.05rem;
  height: 1.05rem;
}

@media (max-width: 760px) {
  .scroll-top-btn {
    /* Sağ alttaki gönder / aksiyon butonlarıyla çakışmasın */
    right: auto;
    left: 0.85rem;
    bottom: calc(1.1rem + env(safe-area-inset-bottom, 0px));
    width: 2.15rem;
    height: 2.15rem;
  }

  .scroll-icon {
    width: 0.95rem;
    height: 0.95rem;
  }
}

.scroll-fade-enter-active,
.scroll-fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.scroll-fade-enter-from,
.scroll-fade-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
