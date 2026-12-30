<script setup lang="ts">
/**
 * Herkese açık sayfaların mobil menüsü: hamburger + tam ekran panel (≤1100px).
 * Geniş ekrandaki karşılığı PublicNavBar; oradaki bağlantılar `pnm-desktop` sınıfıyla aynı genişlikte gizlenir.
 */
import { useGiftVisible } from "~/composables/ui/useGiftVisible";
import store from "~/store/store";

const _store = store();
const route = useRoute();
const open = ref(false);
const mounted = ref(false);
const signedIn = computed(() => mounted.value && !!_store.user?.uid);
const gift = useGiftVisible();

const ART = "https://images.igdb.com/igdb/image/upload/t_screenshot_med";
/** Görselli kartlar (IGDB: Clair Obscur, Rayman Legends) */
const cards = computed(() => [
  ...(gift.value ? [{ to: "/oyun-hediyesi", icon: "mdi-gift-outline", label: tt("Oyun hediyesi"), tag: tt("Ödüllü"), art: `${ART}/ar3lza.jpg`, tone: "#22c55e" }] : []),
  { to: "/turkce-altyazi", icon: "mdi-translate", label: tt("Türkçe Çeviri"), tag: tt("Yeni"), art: `${ART}/t8zhedgdwoileoam4wia.jpg`, tone: "#f97316" },
]);
const TILES = [
  { to: "/kesfet", icon: "mdi-compass-outline", label: tt("Keşfet"), tone: "#34d399" },
  { to: "/forum", icon: "mdi-forum-outline", label: tt("Forum"), tone: "#a78bfa" },
  { to: "/oyun-rehberi", icon: "mdi-book-open-page-variant-outline", label: tt("Oyun rehberleri"), tone: "#38bdf8" },
  { to: "/en-cok-oynananlar", icon: "mdi-fire", label: tt("En çok oynananlar"), tone: "#fb7185" },
];
const ROWS = [
  { to: "/", icon: "mdi-home-outline", label: tt("Anasayfa") },
  { to: "/indir", icon: "mdi-microsoft-windows", label: tt("Windows uygulaması") },
  { to: "/rehber", icon: "mdi-help-circle-outline", label: tt("Yardım ve sorular") },
  { to: "/iletisim", icon: "mdi-email-outline", label: tt("İletişim") },
];
/** Alt sayfada da işaretli: /forum/yeni → Forum */
const on = (to: string) => route.path === to || (to !== "/" && route.path.startsWith(`${to}/`));

function close() {
  open.value = false;
}
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape") close();
}

watch(open, (v) => {
  if (import.meta.client) document.documentElement.style.overflow = v ? "hidden" : "";
});
watch(() => route.path, close);

onMounted(() => {
  mounted.value = true;
  window.addEventListener("keydown", onKey);
});
onUnmounted(() => {
  window.removeEventListener("keydown", onKey);
  document.documentElement.style.overflow = "";
});
</script>

<template>
  <div class="pnm">
    <button
      type="button"
      class="pnm__btn"
      :aria-expanded="open"
      :aria-label="tt('Menüyü aç')"
      @click="open = true"
    >
      <v-icon icon="mdi-menu" size="22" />
    </button>

    <Teleport v-if="open" to="body">
      <div class="pnm__sheet" role="dialog" aria-modal="true" :aria-label="tt('Menü')">
        <div class="pnm__head">
          <NuxtLink to="/" class="pnm__brand" @click="close">
            <img src="/media/brand/oyuntakip-logo.png" alt="" width="40" height="40" />
            <span>npmrungame</span>
          </NuxtLink>
          <button type="button" class="pnm__btn" :aria-label="tt('Menüyü kapat')" @click="close">
            <v-icon icon="mdi-close" size="22" />
          </button>
        </div>
        <nav class="pnm__links" :aria-label="tt('Mobil menü')">
          <div class="pnm__grid">
            <NuxtLink v-for="c in cards" :key="c.to" :to="c.to" class="pnm__card" :class="{ 'pnm__on': on(c.to), 'pnm__card--full': cards.length === 1 }" :style="{ '--tone': c.tone }" @click="close">
              <img :src="c.art" alt="" width="569" height="320" />
              <em>{{ c.tag }}</em>
              <span><v-icon :icon="c.icon" size="18" />{{ c.label }}</span>
            </NuxtLink>
            <NuxtLink v-for="t in TILES" :key="t.to" :to="t.to" class="pnm__tile" :class="{ 'pnm__on': on(t.to) }" :style="{ '--tone': t.tone }" @click="close">
              <i><v-icon :icon="t.icon" size="20" /></i>{{ t.label }}
            </NuxtLink>
          </div>
          <div class="pnm__rows">
            <NuxtLink v-for="r in ROWS" :key="r.to" :to="r.to" :class="{ 'pnm__on': on(r.to) }" @click="close"><v-icon :icon="r.icon" size="20" /><span>{{ r.label }}</span><v-icon icon="mdi-chevron-right" size="20" class="pnm__go" /></NuxtLink>
          </div>
        </nav>
        <div class="pnm__prefs"><CommonAppPreferences variant="rows" /></div>
        <div class="pnm__foot">
          <NuxtLink v-if="signedIn" to="/dashboard" class="pnm__cta" @click="close"><v-icon icon="mdi-view-dashboard-outline" size="19" />{{ tt("Panele dön") }}</NuxtLink>
          <NuxtLink v-else to="/basla" class="pnm__cta" @click="close"><v-icon icon="mdi-rocket-launch" size="19" />{{ tt("Başla") }}</NuxtLink>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style>
@media (max-width: 1100px) {
  .pnm-desktop {
    display: none !important;
  }
}
</style>

<style scoped>
.pnm {
  display: none;
}
.pnm__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
}
.pnm__sheet {
  display: none;
}
@media (max-width: 1100px) {
  .pnm {
    display: block;
  }
  .pnm__sheet {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 1.15rem 1.25rem 0;
    background: color-mix(in srgb, #070b14 var(--dk), #fff);
    color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
    font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
  }
}
.pnm__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}
.pnm__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: inherit;
  text-decoration: none;
  font-weight: 800;
}
.pnm__brand img {
  border-radius: 50%;
}
.pnm__links { display: grid; gap: 1rem; width: 100%; max-width: 34rem; margin-inline: auto; }
.pnm__links a, .pnm__cta { color: inherit; text-decoration: none; font-weight: 750; letter-spacing: -0.015em; }
.pnm__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.65rem; }
.pnm__card, .pnm__tile { position: relative; overflow: hidden; border: 1px solid color-mix(in srgb, var(--tone) 30%, transparent); border-radius: 1.15rem; transition: transform 0.15s, border-color 0.15s; }
.pnm__card:active, .pnm__tile:active { transform: scale(0.97); }
.pnm__card { display: flex; align-items: flex-end; min-height: 8rem; padding: 0.8rem; isolation: isolate; background: #0b1020; }
.pnm__links .pnm__card { color: #fff; font-size: 0.98rem; font-weight: 850; }
.pnm__card--full { grid-column: 1 / -1; }
.pnm__card img { position: absolute; z-index: -2; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.pnm__card::before { content: ""; position: absolute; z-index: -1; inset: 0; background: linear-gradient(0deg, rgb(5 8 15 / 0.94), rgb(5 8 15 / 0.3) 65%, rgb(5 8 15 / 0.1)); }
.pnm__card span { display: flex; align-items: center; gap: 0.4rem; }
.pnm__card span .v-icon { color: var(--tone); }
.pnm__card em { position: absolute; top: 0.65rem; right: 0.65rem; padding: 0.18rem 0.55rem; border-radius: 99px; background: color-mix(in srgb, var(--tone) 72%, #000); font-size: 0.7rem; font-style: normal; font-weight: 850; }
.pnm__tile { display: flex; align-items: center; gap: 0.6rem; min-height: 3.6rem; padding: 0.55rem 0.65rem; background: linear-gradient(150deg, color-mix(in srgb, var(--tone) 17%, transparent), color-mix(in srgb, var(--tone) 4%, transparent)); font-size: 0.9rem; line-height: 1.2; }
.pnm__tile i { display: grid; flex: none; place-items: center; width: 2.2rem; height: 2.2rem; border-radius: 0.7rem; background: color-mix(in srgb, var(--tone) 20%, transparent); color: color-mix(in oklab, var(--tone) var(--ck), #0f172a); }
@media (max-width: 374px) { .pnm__links .pnm__tile { gap: 0.45rem; padding-inline: 0.5rem; font-size: 0.82rem; } }
.pnm__card.pnm__on, .pnm__tile.pnm__on { border-color: var(--tone); box-shadow: inset 0 0 0 1px var(--tone); }
.pnm__rows { overflow: hidden; border: 1px solid rgb(var(--ink) / 0.1); border-radius: 1.15rem; background: rgb(var(--ink) / 0.035); }
.pnm__rows a { display: flex; align-items: center; gap: 0.8rem; min-height: 3.15rem; padding: 0 1rem; font-size: 0.96rem; font-weight: 700; }
.pnm__rows a + a { border-top: 1px solid rgb(var(--ink) / 0.08); }
.pnm__rows a span { flex: 1; }
.pnm__rows a > .v-icon { opacity: 0.7; }
.pnm__rows a > .pnm__go { opacity: 0.4; }
.pnm__rows a.pnm__on { background: rgb(52 211 153 / 0.12); color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt)); }
.pnm__prefs { width: 100%; max-width: 34rem; margin: 1rem auto; }
/* Ana düğme uzun menüde de hep görünür */
.pnm__foot { position: sticky; bottom: 0; width: 100%; max-width: 34rem; margin: auto auto 0; padding: 0.9rem 0 max(1rem, env(safe-area-inset-bottom, 0px)); background: linear-gradient(0deg, color-mix(in srgb, #070b14 var(--dk), #fff) 70%, transparent); }
.pnm__cta { display: flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 3.2rem; border-radius: 1rem; background: linear-gradient(135deg, color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb))); color: color-mix(in srgb, #04150e var(--gk), #fff); font-size: 1.02rem; font-weight: 850; }
.pnm__sheet a:focus-visible, .pnm__btn:focus-visible { outline: 2px solid #34d399; outline-offset: 2px; }
.pnm__card, .pnm__tile, .pnm__rows { animation: pnm-in 0.32s ease-out backwards; }
.pnm__grid > :nth-child(n + 3) { animation-delay: 0.05s; }
.pnm__rows { animation-delay: 0.1s; }
@keyframes pnm-in { from { opacity: 0; transform: translateY(12px); } }
@media (prefers-reduced-motion: reduce) { .pnm__card, .pnm__tile, .pnm__rows { animation: none; transition: none; } }
</style>
