<script setup lang="ts">
/**
 * Keşfet sinema hero'su: bu haftanın en çok yükselen oyunları.
 * Büyük arka plan trailer'ı + sağ altta poster şeridi; poster'a tıklayınca ya da ~9 sn'de bir sıradakine geçer.
 * Veri /api/trending (1 sa Redis); Firestore'a gitmez. CTA → En çok oynananlar · Dünyada bu hafta.
 */
import { sharedFetch } from "~/utils/common/sharedFetch";

/** Yükselen yoksa varsayılan slot (sayfanın kendi hero banner'ı) gösterilir. */
defineProps<{ pageTitle?: string }>();

type TrendGame = {
  rank: number;
  lastWeekRank: number;
  appId: number;
  name: string;
  current: number | null;
  peakToday: number | null;
  delta: number | null;
  siteCount?: number;
  siteNames?: string[];
  shot?: string;
  genres?: string[];
  summary?: string;
  price?: { free: boolean; text?: string; discount?: number };
  trailer?: { hls: string; mp4?: string };
  beat?: { main: number };
};

const risers = ref<TrendGame[]>([]);
const loaded = ref(false);
const idx = ref(0);
const active = computed<TrendGame | null>(() => risers.value[idx.value] || null);
const hovered = ref(false);
/** Sıradaki oyuna geçişe kadar 0→1 dolan oran (pager halkasını besler) */
const progress = ref(0);

/** Arka plan trailer'ı: yalnızca masaüstü/mobil web'de (veri tasarrufu, yavaş bağlantı ve hareket-azaltmada kapalı) */
const videoOn = ref(false);
const videoReady = ref(false);
const videoFail = ref(false);
const vidEl = ref<HTMLVideoElement | null>(null);
let hlsInst: { destroy: () => void } | null = null;
let rafId = 0;
let lastTs = 0;
let trailerTimer: ReturnType<typeof setTimeout> | null = null;

const compact = new Intl.NumberFormat(dateLocale(), { notation: "compact", maximumFractionDigits: 1 });
const nfk = (n: number | null | undefined) => (n == null ? "—" : compact.format(n));

const RANK_HREF = "/en-cok-oynananlar#dunyada";
const ROTATE_MS = 12000; // otomatik geçiş
const HOVER_MS = 45000; // büyük kartın üstünde mouse varken yavaşlar
const TRAILER_DELAY = 900; // seçimden sonra trailer ~1 sn içinde başlar
const posterOf = (g: TrendGame) =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_600x900.jpg`;
const headerOf = (g: TrendGame) =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/header.jpg`;
const storeHref = (g: TrendGame) => `https://store.steampowered.com/app/${g.appId}`;

/** Aktif oyunun arka planı: ekran görüntüsü → library_hero → header */
const heroFallbackOk = ref(true);
const bg = computed(() => {
  const g = active.value;
  if (!g) return "";
  if (g.shot) return g.shot;
  return heroFallbackOk.value
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_hero.jpg`
    : headerOf(g);
});

/** Poster yoksa: portre kapsül → header → ekran görüntüsü → boş (tile arka planı görünür) */
function onPosterErr(e: Event, g: TrendGame) {
  const img = e.target as HTMLImageElement | null;
  if (!img) return;
  const step = img.dataset.fb || "0";
  if (step === "0") {
    img.dataset.fb = "1";
    img.src = headerOf(g);
  } else if (step === "1" && g.shot) {
    img.dataset.fb = "2";
    img.src = g.shot;
  } else {
    img.dataset.fb = "x";
    img.style.display = "none";
  }
}

const reducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Trailer oynatılabilir mi: veri/pil/erişilebilirlik dostu varsayılanlar */
function videoAllowed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (c?.saveData) return false;
    if (typeof c?.effectiveType === "string" && /(^|\b)(slow-2g|2g|3g)\b/i.test(c.effectiveType)) return false;
  } catch {
    /* bilgi yoksa oynat */
  }
  return true;
}

/** mp4 varsa yerel oynat (hafif); yoksa HLS: Safari yerel, diğerleri hls.js (tembel import). */
async function attachVideo() {
  const v = vidEl.value;
  const t = active.value?.trailer;
  if (!v || !t) return;
  const play = () => void v.play().catch(() => {});
  try {
    if (t.mp4) {
      v.src = t.mp4;
      play();
      return;
    }
    if (v.canPlayType("application/vnd.apple.mpegurl")) {
      v.src = t.hls;
      play();
      return;
    }
    const Hls = (await import("hls.js")).default;
    if (!Hls.isSupported()) {
      videoFail.value = true;
      return;
    }
    const hls = new Hls({ capLevelToPlayerSize: true, maxBufferLength: 12, startLevel: -1 });
    hlsInst = hls;
    hls.loadSource(t.hls);
    hls.attachMedia(v);
    hls.on(Hls.Events.MANIFEST_PARSED, play);
    hls.on(Hls.Events.ERROR, (_e: unknown, data: { fatal?: boolean }) => {
      if (data?.fatal) videoFail.value = true;
    });
  } catch {
    videoFail.value = true;
  }
}

function teardownVideo() {
  hlsInst?.destroy();
  hlsInst = null;
  const v = vidEl.value;
  if (v) {
    try {
      v.pause();
      v.removeAttribute("src");
      v.load();
    } catch {
      /* yok say */
    }
  }
  videoOn.value = false;
  videoReady.value = false;
  videoFail.value = false;
}

function startVideo() {
  if (!active.value?.trailer || !videoAllowed()) return;
  videoOn.value = true;
  void nextTick(attachVideo);
}

/** Aktif oyun değişince: trailer'ı sıfırla, yeni poster/görsel görünür, ~1 sn sonra trailer başlar */
watch(
  () => active.value?.appId,
  (id) => {
    teardownVideo();
    heroFallbackOk.value = true;
    if (trailerTimer) clearTimeout(trailerTimer);
    if (!id) return;
    trailerTimer = setTimeout(() => startVideo(), TRAILER_DELAY);
  }
);

function select(i: number) {
  const n = risers.value.length;
  if (!n) return;
  idx.value = ((i % n) + n) % n;
  progress.value = 0; // sayaç ve halka sıfırlanır
}
/** Dar ekranda şerit kayar: seçilen afiş görünmüyorsa oraya kaydırılır (sayfa yerinden oynamaz) */
const strip = ref<HTMLElement | null>(null);
watch(idx, async (i) => {
  await nextTick();
  const box = strip.value, el = box?.children[i] as HTMLElement | undefined;
  if (!box || !el) return;
  const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
  if (r.left >= b.left && r.right <= b.right) return;
  box.scrollBy({ left: r.left - b.left - (b.width - r.width) / 2, behavior: reducedMotion() ? "auto" : "smooth" });
});
const next = () => select(idx.value + 1);
const prev = () => select(idx.value - 1);

/** Kare-kare sayaç: büyük kartın üstünde mouse varken süre uzar (progress halkası pürüzsüz uyum sağlar) */
function frame(ts: number) {
  rafId = requestAnimationFrame(frame);
  if (risers.value.length < 2 || reducedMotion() || (typeof document !== "undefined" && document.hidden)) {
    lastTs = ts;
    return;
  }
  if (!lastTs) {
    lastTs = ts;
    return;
  }
  const dt = Math.min(ts - lastTs, 100); // sekme geri gelince büyük sıçramayı engelle
  lastTs = ts;
  const period = hovered.value ? HOVER_MS : ROTATE_MS;
  if (progress.value + dt / period >= 1) next();
  else progress.value += dt / period;
}

onMounted(async () => {
  try {
    const res = await sharedFetch<{ risers?: TrendGame[] }>("/api/trending", {}, { ttlMs: 300_000 });
    risers.value = (res?.risers || []).filter((g) => g.appId && g.name);
  } catch {
    risers.value = [];
  } finally {
    loaded.value = true;
  }
  rafId = requestAnimationFrame(frame);
});

onBeforeUnmount(() => {
  if (rafId) cancelAnimationFrame(rafId);
  if (trailerTimer) clearTimeout(trailerTimer);
  teardownVideo();
});
</script>

<template>
  <div v-if="!loaded" class="cine cine--sk" aria-hidden="true">
    <span class="cine__sk cine__sk--chip" />
    <span class="cine__sk cine__sk--title" />
    <span class="cine__sk cine__sk--sub" />
  </div>

  <section
    v-else-if="active"
    class="cine k-dark"
    @mouseenter="hovered = true"
    @mouseleave="hovered = false"
  >
    <h1 v-if="pageTitle" class="cine__page">{{ pageTitle }}</h1>

    <span class="cine__bg" :style="{ backgroundImage: `url(${bg})` }" aria-hidden="true" />
    <video
      v-if="videoOn && active.trailer && !videoFail"
      ref="vidEl"
      class="cine__vid"
      :class="{ 'is-on': videoReady }"
      muted
      loop
      playsinline
      preload="auto"
      aria-hidden="true"
      tabindex="-1"
      @loadeddata="videoReady = true"
      @error="videoFail = true"
    />
    <span class="cine__veil" aria-hidden="true" />

    <span v-if="active.current != null" class="cine__live">
      <span class="cine__dot" aria-hidden="true" />
      <b class="cine__live-n">{{ nfk(active.current) }}</b>
      <span class="cine__live-l">{{ tt("şu an oynuyor") }}</span>
    </span>

    <div class="cine__content">
      <p class="cine__eyebrow">
        <v-icon icon="mdi-fire" size="16" class="cine__fire" />
        {{ tt("Haftanın yükselenleri") }}
      </p>
      <h2 class="cine__title">{{ active.name }}</h2>

      <div v-if="active.genres?.length" class="cine__genres">
        <span v-for="g in active.genres" :key="g" class="cine__genre">{{ g }}</span>
      </div>

      <div class="cine__meta">
        <span v-if="active.beat" class="cine__rank">
          <v-icon icon="mdi-clock-outline" size="14" />
          {{ isEnglish() ? `${Math.round(active.beat.main)}h · Main story` : `${Math.round(active.beat.main)} saat · Ana hikaye` }}
        </span>
        <span v-else-if="active.lastWeekRank > 0" class="cine__rank">
          {{ isEnglish() ? `#${active.lastWeekRank} → #${active.rank}` : `${active.lastWeekRank}. → ${active.rank}.` }}
        </span>
        <span v-if="active.siteCount" class="cine__site">
          <v-icon icon="mdi-account-group-outline" size="14" />
          {{ isEnglish() ? `${active.siteCount} on npmrungame` : `npmrungame'de ${active.siteCount} kişi` }}
        </span>
      </div>

      <p v-if="active.summary" class="cine__summary">{{ active.summary }}</p>

      <div class="cine__cta">
        <NuxtLink :to="RANK_HREF" class="cine__btn cine__btn--primary">
          {{ tt("Dünya sıralaması") }}
          <v-icon icon="mdi-arrow-right" size="18" />
        </NuxtLink>
        <a
          :href="storeHref(active)"
          target="_blank"
          rel="noopener"
          class="cine__btn cine__btn--ghost"
          :class="{ 'cine__btn--free': active.price?.free }"
        >
          <template v-if="active.price?.free">
            <v-icon icon="mdi-gift-outline" size="17" />{{ tt("Ücretsiz") }}
          </template>
          <template v-else>
            <v-icon icon="mdi-steam" size="18" />
            <b v-if="active.price?.discount" class="cine__disc">-%{{ active.price.discount }}</b>
            {{ active.price?.text || tt("Steam'de") }}
          </template>
        </a>
      </div>
    </div>

    <div v-if="risers.length > 1" class="cine__rail">
      <div class="cine__pager">
        <svg class="cine__prog" viewBox="0 0 120 38" preserveAspectRatio="none" aria-hidden="true">
          <rect class="cine__prog-track" x="1" y="1" width="118" height="36" rx="18" ry="18" pathLength="1" />
          <rect
            class="cine__prog-bar"
            x="1"
            y="1"
            width="118"
            height="36"
            rx="18"
            ry="18"
            pathLength="1"
            :style="{ strokeDashoffset: 1 - progress }"
          />
        </svg>
        <button type="button" class="cine__nav" :aria-label="tt('Önceki')" @click="prev">
          <v-icon icon="mdi-chevron-left" size="20" />
        </button>
        <span class="cine__count">{{ idx + 1 }} / {{ risers.length }}</span>
        <button type="button" class="cine__nav" :aria-label="tt('Sonraki')" @click="next">
          <v-icon icon="mdi-chevron-right" size="20" />
        </button>
      </div>
      <div ref="strip" class="cine__posters">
        <button
          v-for="(g, i) in risers"
          :key="g.appId"
          type="button"
          class="cine__poster"
          :class="{ 'is-active': i === idx }"
          :title="g.name"
          :aria-label="g.name"
          :aria-current="i === idx ? 'true' : undefined"
          @click="select(i)"
        >
          <img :src="posterOf(g)" alt="" loading="lazy" @error="onPosterErr($event, g)" />
        </button>
      </div>
    </div>
  </section>

  <slot v-else />
</template>

<style scoped>
.cine {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: block;
  min-height: clamp(460px, 60vw, 700px);
  padding: clamp(1.4rem, 3.4vw, 2.8rem);
  background: #0a0e17;
  border-radius: 1.6rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  margin: 0 0 1.35rem;
  box-shadow: 0 20px 50px rgb(0 0 0 / calc(0.35 * var(--sh)));
}
.cine__bg {
  position: absolute;
  inset: 0;
  z-index: -2;
  background-size: cover;
  background-position: center 32%;
  transform: scale(1.03);
  filter: saturate(1.1) brightness(1.04);
  transition: opacity 0.5s ease;
}
.cine__vid {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transform: scale(1.03);
  filter: saturate(1.06) brightness(1);
  transition: opacity 0.7s ease;
}
.cine__vid.is-on {
  opacity: 1;
}
.cine__veil {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(90deg, rgba(5, 8, 14, 0.9) 0%, rgba(5, 8, 14, 0.5) 34%, rgba(5, 8, 14, 0.08) 62%, transparent 78%),
    linear-gradient(0deg, rgba(5, 8, 14, 0.92) 2%, rgba(5, 8, 14, 0.25) 42%, transparent 66%);
}
.cine__page {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* Sağ üst: canlı oyuncu */
.cine__live {
  position: absolute;
  top: clamp(1rem, 2.4vw, 1.6rem);
  right: clamp(1rem, 2.4vw, 1.6rem);
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.85rem;
  border-radius: 0.9rem;
  background: rgb(10 14 23 / 0.5);
  border: 1px solid rgb(255 255 255 / 0.14);
  backdrop-filter: blur(10px);
  white-space: nowrap;
  color: #fff;
}
.cine__live-n {
  font-size: 1.1rem;
  font-weight: 900;
  line-height: 1;
}
.cine__live-l {
  font-size: 0.64rem;
  font-weight: 700;
  opacity: 0.82;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.cine__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f87171;
  animation: cine-pulse 1.4s ease-out infinite;
}

/* Sol alt: içerik */
.cine__content {
  position: absolute;
  left: clamp(1.4rem, 3.4vw, 2.8rem);
  right: clamp(1.4rem, 3.4vw, 2.8rem);
  bottom: clamp(1.4rem, 3.2vw, 2.6rem);
  max-width: min(58%, 640px);
  z-index: 2;
}
.cine__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: color-mix(in oklab, #fdba74 var(--ck), #895200);
}
.cine__fire {
  color: color-mix(in oklab, #fb923c var(--ck), #924b00);
}
.cine__title {
  margin: 0 0 0.6rem;
  font-size: clamp(2rem, 5.2vw, 3.8rem);
  font-weight: 900;
  line-height: 1.05;
  letter-spacing: -0.01em;
  text-shadow: 0 3px 22px rgb(0 0 0 / calc(0.7 * var(--sh)));
}
.cine__genres {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0 0 0.7rem;
}
.cine__genre {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0b1220);
  background: rgb(255 255 255 / 0.1);
  border: 1px solid rgb(255 255 255 / 0.14);
  backdrop-filter: blur(8px);
}
.cine__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.cine__price {
  font-size: 0.8rem;
  font-weight: 800;
  padding: 0.28rem 0.62rem;
  border-radius: 999px;
}
.cine__price--paid {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  background: rgb(10 14 23 / 0.6);
  border: 1px solid rgb(255 255 255 / 0.16);
  color: #fff;
  backdrop-filter: blur(8px);
}
.cine__price--free {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  background: rgba(6, 78, 59, 0.9);
  color: #6ee7b7;
}
.cine__disc {
  font-weight: 900;
  font-size: 0.72rem;
  color: #052e16;
  background: #4ade80;
  padding: 0.05rem 0.38rem;
  border-radius: 6px;
}
.cine__rank,
.cine__site {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: rgb(10 14 23 / 0.45);
  backdrop-filter: blur(8px);
  color: color-mix(in oklab, rgba(232, 238, 247, 0.92) var(--tn), rgb(11 18 32 / 1));
}
.cine__site {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}
.cine__summary {
  margin: 0.75rem 0 0;
  max-width: 54ch;
  font-size: 0.9rem;
  line-height: 1.45;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.92) var(--tn), rgb(30 41 59 / 1));
  text-shadow: 0 2px 10px rgb(0 0 0 / calc(0.5 * var(--sh)));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.cine__cta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 1rem;
}
.cine__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  font-weight: 800;
  padding: 0.62rem 1.05rem;
  border-radius: 0.9rem;
  text-decoration: none;
  transition: transform 0.18s ease, box-shadow 0.18s ease, background 0.18s ease;
}
.cine__btn--primary {
  color: #fff;
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.98), rgba(16, 185, 129, 0.95));
  box-shadow: 0 8px 22px rgb(0 0 0 / 0.32);
}
.cine__btn--primary:hover {
  transform: translateY(-1px);
  box-shadow: 0 12px 28px rgb(0 0 0 / 0.44);
  color: #fff;
}
.cine__btn--ghost {
  color: #fff;
  background: rgb(10 14 23 / 0.5);
  border: 1px solid rgb(255 255 255 / 0.18);
  backdrop-filter: blur(8px);
}
.cine__btn--ghost:hover {
  transform: translateY(-1px);
  background: rgb(10 14 23 / 0.68);
  color: #fff;
}
.cine__btn--free {
  color: #6ee7b7;
  background: rgba(6, 78, 59, 0.78);
  border-color: rgb(52 211 153 / 0.4);
}
.cine__btn--free:hover {
  color: #a7f3d0;
  background: rgba(6, 78, 59, 0.92);
}

/* Sağ alt: poster şeridi + sayfalama */
.cine__rail {
  position: absolute;
  right: clamp(1.4rem, 3.4vw, 2.8rem);
  bottom: clamp(1.4rem, 3.2vw, 2.6rem);
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.6rem;
  max-width: min(42%, 440px);
}
.cine__pager {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.4rem;
  border-radius: 999px;
  background: rgb(10 14 23 / 0.5);
  border: 1px solid rgb(255 255 255 / 0.12);
  backdrop-filter: blur(10px);
}
/* İnce, soft progress çizgisi tüm navigation kartının border'ında eşit ve pürüzsüz döner (SVG kontur, JS her kare dashoffset'i günceller) */
.cine__prog {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}
.cine__prog-track,
.cine__prog-bar {
  fill: none;
  vector-effect: non-scaling-stroke;
}
.cine__prog-track {
  stroke: rgb(255 255 255 / 0.1);
  stroke-width: 1.4;
}
.cine__prog-bar {
  stroke: color-mix(in srgb, #34d399 var(--gk), #60a5fa);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-dasharray: 1;
  filter: drop-shadow(0 0 2px color-mix(in srgb, #34d399 var(--gk), #60a5fa));
}
.cine__nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  color: #fff;
  background: rgb(255 255 255 / 0.08);
  transition: background 0.18s ease, transform 0.18s ease;
}
.cine__nav:hover {
  background: rgb(255 255 255 / 0.2);
  transform: scale(1.06);
}
.cine__count {
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: #fff;
  min-width: 2.4rem;
  text-align: center;
}
.cine__posters {
  display: flex;
  gap: 0.55rem;
  overflow-x: auto;
  padding: 0.25rem 0.1rem 0.35rem;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.cine__posters::-webkit-scrollbar {
  display: none;
}
.cine__poster {
  flex: 0 0 auto;
  width: clamp(64px, 6.6vw, 92px);
  aspect-ratio: 2 / 3;
  border-radius: 0.6rem;
  overflow: hidden;
  padding: 0;
  cursor: pointer;
  border: 2px solid transparent;
  background: linear-gradient(145deg, #1b2534, #0d1420);
  box-shadow: 0 8px 20px rgb(0 0 0 / 0.4);
  opacity: 0.68;
  transform: translateY(0);
  transition: opacity 0.2s ease, transform 0.2s ease, border-color 0.2s ease;
}
.cine__poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.cine__poster:hover {
  opacity: 1;
  transform: translateY(-3px);
}
.cine__poster.is-active {
  opacity: 1;
  border-color: color-mix(in srgb, #34d399 var(--gk), #60a5fa);
  box-shadow: 0 10px 26px rgb(0 0 0 / 0.5);
}

@keyframes cine-pulse {
  0% { box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.75); }
  70% { box-shadow: 0 0 0 7px rgba(248, 113, 113, 0); }
  100% { box-shadow: 0 0 0 0 rgba(248, 113, 113, 0); }
}

/* iskelet */
.cine--sk {
  min-height: clamp(460px, 60vw, 700px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 0.6rem;
  border-color: rgb(var(--ink) / 0.08);
  background: linear-gradient(135deg, color-mix(in srgb, #131c2b var(--dk), #fff), color-mix(in srgb, #0c121d var(--dk), #fff));
}
.cine__sk {
  display: block;
  border-radius: 8px;
  background: linear-gradient(100deg, rgb(var(--ink) / 0.05) 30%, rgba(251, 146, 60, 0.16) 50%, rgb(var(--ink) / 0.05) 70%);
  background-size: 200% 100%;
  animation: cine-shimmer 1.4s linear infinite;
}
.cine__sk--chip { width: 12rem; height: 0.9rem; }
.cine__sk--title { width: min(26rem, 70%); height: 3rem; }
.cine__sk--sub { width: min(16rem, 50%); height: 1.4rem; border-radius: 999px; }
@keyframes cine-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

/* Dar ekran: içerik tam genişlik, poster şeridi altında */
@media (max-width: 900px) {
  .cine {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
  }
  .cine__content {
    position: static;
    max-width: none;
    margin-top: auto;
  }
  .cine__rail {
    position: static;
    align-items: flex-start;
    max-width: none;
    width: 100%;
    margin-top: 1rem;
  }
  /* Kartın kenarından kenarına kayan şerit */
  .cine__posters {
    --pad: clamp(1.4rem, 3.4vw, 2.8rem);
    box-sizing: border-box;
    width: calc(100% + 2 * var(--pad));
    margin-inline: calc(-1 * var(--pad));
    padding-inline: var(--pad);
    scroll-padding-inline: var(--pad);
    scroll-snap-type: x proximity;
    overscroll-behavior-x: contain;
  }
  .cine__poster {
    scroll-snap-align: start;
  }
  /* Başlığın üstüne binmesin diye kendi satırında */
  .cine__live {
    position: static;
    align-self: flex-end;
    margin-bottom: 0.8rem;
  }
  .cine__summary {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .cine__dot, .cine__sk { animation: none; }
  .cine__vid { transition: none; }
}
</style>
