<script setup lang="ts">
/**
 * Çok geniş ekranda (2400px+) geniş görünüm kapalıysa bir kez önerir.
 * "Şimdi değil" bu oturum için, "Bir daha gösterme" bu cihaz için kapatır. Sahip `?demo=genis` ile her zaman görebilir.
 */
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { useWideLayout } from "~/composables/ui/useWideLayout";

const MIN_WIDTH = 2400;
const DELAY_MS = 4000;
const NEVER_KEY = "npmrungame-wide-suggest";
const LATER_KEY = "npmrungame-wide-suggest-later";

const route = useRoute();
const router = useRouter();
const { owner } = useRoleCaps();
const { wide, setWide } = useWideLayout();
const { locale } = useAppLocale();
const L = (t: string, e: string) => (locale.value === "en" ? e : t);

const open = ref(false);
/** "Dene"den sonra kısa süre geri alma şansı */
const tried = ref(false);
const width = ref(0);
const demo = computed(() => owner.value && route.query.demo === "genis");

function stored(store: Storage, key: string) {
  try {
    return store.getItem(key) === "1";
  } catch {
    return false;
  }
}
function remember(store: Storage, key: string) {
  try {
    store.setItem(key, "1");
  } catch {
    /* depolama kapalı */
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;
let undoTimer: ReturnType<typeof setTimeout> | undefined;
function check() {
  width.value = window.innerWidth;
  if (demo.value) return void (open.value = true);
  if (open.value || tried.value || wide.value) return;
  if (window.innerWidth < MIN_WIDTH || stored(localStorage, NEVER_KEY) || stored(sessionStorage, LATER_KEY)) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (!wide.value && window.innerWidth >= MIN_WIDTH) open.value = true;
  }, DELAY_MS);
}

function endDemo() {
  if (!demo.value) return;
  const query = { ...route.query };
  delete query.demo;
  void router.replace({ query });
}
function tryIt() {
  setWide(true);
  open.value = false;
  tried.value = true;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => (tried.value = false), 8000);
  endDemo();
}
function undo() {
  setWide(false);
  tried.value = false;
}
function later() {
  open.value = false;
  if (!demo.value) remember(sessionStorage, LATER_KEY);
  endDemo();
}
function never() {
  open.value = false;
  if (!demo.value) remember(localStorage, NEVER_KEY);
  endDemo();
}

onMounted(() => {
  // html.wide sınıfı açılışta konur; useWideLayout onMounted'da okur
  void nextTick(check);
  window.addEventListener("resize", check, { passive: true });
});
watch(demo, (on) => (on ? check() : undefined));
onBeforeUnmount(() => {
  clearTimeout(timer);
  clearTimeout(undoTimer);
  window.removeEventListener("resize", check);
});
</script>

<template>
  <Transition name="pws">
    <aside v-if="open" class="pws" role="dialog" :aria-label="L('Geniş görünüm önerisi', 'Wide layout suggestion')">
      <button type="button" class="pws__x" :aria-label="L('Kapat', 'Close')" @click="later"><v-icon icon="mdi-close" size="18" /></button>
      <div class="pws__art" aria-hidden="true">
        <span class="pws__screen">
          <i /><i /><i />
        </span>
        <v-icon icon="mdi-arrow-expand-horizontal" size="20" class="pws__arrow" />
      </div>
      <div class="pws__body">
        <span class="pws__eyebrow">{{ L("Ekranın oldukça geniş", "That's a wide screen") }} · {{ width }}px</span>
        <strong class="pws__title">{{ L("Geniş görünümü denemek ister misin?", "Want to try the wide layout?") }}</strong>
        <p class="pws__text">{{ L("Sayfalar ekranına yayılır, daha çok oyun ve kart aynı anda görünür. İstediğin an Hesap → Görünüm'den kapatabilirsin.", "Pages spread across your screen so you see more games and cards at once. Turn it off anytime in Account → Display.") }}</p>
        <div class="pws__actions">
          <button type="button" class="pws__go" @click="tryIt"><v-icon icon="mdi-monitor-dashboard" size="18" />{{ L("Geniş görünümü dene", "Try wide layout") }}</button>
          <button type="button" class="pws__ghost" @click="later">{{ L("Şimdi değil", "Not now") }}</button>
        </div>
        <button type="button" class="pws__never" @click="never">{{ L("Bir daha gösterme", "Don't show again") }}</button>
      </div>
    </aside>
  </Transition>
  <Transition name="pws">
    <div v-if="tried" class="pws pws--done" role="status">
      <v-icon icon="mdi-check-circle" size="20" class="pws__ok" />
      <span>{{ L("Geniş görünüm açık", "Wide layout is on") }}</span>
      <button type="button" class="pws__ghost" @click="undo"><v-icon icon="mdi-undo-variant" size="16" />{{ L("Geri al", "Undo") }}</button>
    </div>
  </Transition>
</template>

<style scoped>
.pws {
  position: fixed;
  right: 1.25rem;
  bottom: 5.5rem;
  z-index: 60;
  display: flex;
  gap: 1rem;
  width: min(30rem, calc(100vw - 2rem));
  padding: 1.1rem 1.2rem;
  border-radius: 20px;
  color: #e8edf6;
  background: linear-gradient(150deg, rgb(16 34 30 / 0.97), rgb(9 13 22 / 0.97));
  border: 1px solid rgb(52 211 153 / 0.35);
  box-shadow: 0 24px 60px -18px rgb(0 0 0 / 0.6), 0 0 0 1px rgb(255 255 255 / 0.03) inset;
  backdrop-filter: blur(12px);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}
.pws__x { position: absolute; top: 0.55rem; right: 0.55rem; display: grid; place-items: center; width: 1.9rem; height: 1.9rem; border-radius: 999px; color: rgb(226 232 240 / 0.6); }
.pws__x:hover { color: #fff; background: rgb(255 255 255 / 0.08); }
.pws__art { position: relative; flex: none; display: grid; place-items: center; width: 4.6rem; height: 4.6rem; border-radius: 16px; background: rgb(52 211 153 / 0.1); border: 1px solid rgb(52 211 153 / 0.25); }
.pws__screen { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3px; width: 2.9rem; height: 1.9rem; padding: 3px; border-radius: 5px; border: 2px solid #34d399; animation: pws-stretch 2.6s ease-in-out infinite; }
.pws__screen i { border-radius: 2px; background: rgb(52 211 153 / 0.45); }
.pws__arrow { position: absolute; bottom: 0.35rem; color: #34d399; }
.pws__body { display: grid; gap: 0.35rem; min-width: 0; padding-right: 1.2rem; }
.pws__eyebrow { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; color: #34d399; }
.pws__title { font-size: 1.02rem; font-weight: 900; line-height: 1.3; color: #fff; }
.pws__text { margin: 0; font-size: 0.83rem; line-height: 1.55; color: rgb(226 232 240 / 0.72); }
.pws__actions { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.5rem; }
.pws__go { display: inline-flex; align-items: center; gap: 0.4rem; height: 2.5rem; padding: 0 1rem; border-radius: 12px; font-size: 0.86rem; font-weight: 900; color: #04140c; background: linear-gradient(135deg, #34d399, #22d3ee); box-shadow: 0 10px 24px -10px rgb(52 211 153 / 0.8); transition: transform 0.15s, filter 0.15s; }
.pws__go:hover { transform: translateY(-1px); filter: brightness(1.06); }
.pws__ghost { display: inline-flex; align-items: center; gap: 0.35rem; height: 2.5rem; padding: 0 0.95rem; border-radius: 12px; font-size: 0.84rem; font-weight: 800; color: #e2e8f0; background: rgb(255 255 255 / 0.06); border: 1px solid rgb(255 255 255 / 0.1); }
.pws__ghost:hover { background: rgb(255 255 255 / 0.1); }
.pws__never { justify-self: start; margin-top: 0.15rem; padding: 0; font-size: 0.74rem; font-weight: 600; color: rgb(226 232 240 / 0.5); text-decoration: underline; text-underline-offset: 3px; }
.pws__never:hover { color: rgb(226 232 240 / 0.8); }
.pws--done { align-items: center; gap: 0.6rem; width: auto; padding: 0.6rem 0.7rem 0.6rem 1rem; font-size: 0.88rem; font-weight: 800; }
.pws__ok { color: #34d399; }

.pws-enter-active, .pws-leave-active { transition: opacity 0.3s ease, transform 0.3s ease; }
.pws-enter-from, .pws-leave-to { opacity: 0; transform: translateY(14px) scale(0.98); }
@keyframes pws-stretch { 0%, 100% { transform: scaleX(0.8); } 50% { transform: scaleX(1.12); } }
@media (prefers-reduced-motion: reduce) { .pws__screen { animation: none; } .pws-enter-active, .pws-leave-active { transition: none; } }

:global(.panel-shell[data-theme="light"] .pws) { color: #0f172a; background: linear-gradient(150deg, #f0fdf8, #ffffff); border-color: rgb(16 185 129 / 0.35); box-shadow: 0 24px 50px -20px rgb(15 23 42 / 0.3); }
:global(.panel-shell[data-theme="light"] .pws__title) { color: #0f172a; }
:global(.panel-shell[data-theme="light"] .pws__text) { color: #475569; }
:global(.panel-shell[data-theme="light"] .pws__eyebrow), :global(.panel-shell[data-theme="light"] .pws__ok) { color: #059669; }
:global(.panel-shell[data-theme="light"] .pws__ghost) { color: #1e293b; background: #f1f5f9; border-color: #e2e8f0; }
:global(.panel-shell[data-theme="light"] .pws__never), :global(.panel-shell[data-theme="light"] .pws__x) { color: #64748b; }
</style>
