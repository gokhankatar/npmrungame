<script setup lang="ts">
/**
 * Keşfet: "Haftanın yükseleni" — dünyada geçen haftaya göre en çok sıra atlayan oyun.
 * Veri /api/trending (1 sa Redis); Firestore'a gitmez. Tıklayınca En çok oynananlar → Dünyada bu hafta.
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
  price?: { free: boolean; text?: string; discount?: number };
  trailer?: { hls: string; mp4?: string };
};

const game = ref<TrendGame | null>(null);
const loaded = ref(false);
const heroOk = ref(true);

/** Arka plan trailer'ı: yalnızca masaüstü/mobil web'de (veri tasarrufu, yavaş bağlantı ve hareket-azaltmada kapalı) */
const videoOn = ref(false);
const videoReady = ref(false);
const videoFail = ref(false);
const vidEl = ref<HTMLVideoElement | null>(null);
let hlsInst: { destroy: () => void } | null = null;

const compact = new Intl.NumberFormat(dateLocale(), { notation: "compact", maximumFractionDigits: 1 });
const nfk = (n: number | null | undefined) => (n == null ? "—" : compact.format(n));

const hero = computed(() =>
  game.value ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${game.value.appId}/library_hero.jpg` : ""
);
const header = computed(() =>
  game.value
    ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.value.appId}/header.jpg`
    : ""
);

/** Poster: video yüklenene kadar görünen durağan arka plan */
const poster = computed(() => game.value?.shot || (heroOk.value ? hero.value : header.value));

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
  const t = game.value?.trailer;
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

onMounted(async () => {
  try {
    const res = await sharedFetch<{ risers?: TrendGame[] }>("/api/trending", {}, { ttlMs: 300_000 });
    game.value = res?.risers?.[0] || null;
  } catch {
    game.value = null;
  } finally {
    loaded.value = true;
  }
  if (game.value?.trailer && videoAllowed()) {
    const start = () => {
      videoOn.value = true;
      void nextTick(attachVideo);
    };
    // ilk boyama ile yarışmasın: boşta başlat
    if ("requestIdleCallback" in window) (window as unknown as { requestIdleCallback: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback(start, { timeout: 1600 });
    else setTimeout(start, 700);
  }
});

onBeforeUnmount(() => {
  hlsInst?.destroy();
  hlsInst = null;
});
</script>

<template>
  <div v-if="!loaded" class="dwr dwr--sk" aria-hidden="true">
    <span class="dwr__sk dwr__sk--chip" />
    <span class="dwr__sk dwr__sk--title" />
    <span class="dwr__sk dwr__sk--sub" />
  </div>

  <NuxtLink
    v-else-if="game"
    to="/en-cok-oynananlar#dunyada"
    class="dwr k-dark"
    :aria-label="tt(`Haftanın yükseleni: {0}`, [game.name])"
  >
    <span
      class="dwr__bg"
      :style="{ backgroundImage: `url(${poster})` }"
      aria-hidden="true"
    />
    <img v-if="!game.shot && heroOk" :src="hero" alt="" class="dwr__probe" @error="heroOk = false" />
    <video
      v-if="videoOn && game.trailer && !videoFail"
      ref="vidEl"
      class="dwr__vid"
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
    <span class="dwr__veil" aria-hidden="true" />

    <div class="dwr__body">
      <h1 v-if="pageTitle" class="dwr__page">{{ pageTitle }}</h1>
      <p class="dwr__eyebrow">
        <v-icon icon="mdi-fire" size="16" class="dwr__fire" />
        {{ tt("Haftanın yükseleni · dünya geneli") }}
      </p>
      <h2 class="dwr__title">{{ game.name }}</h2>
      <div v-if="game.genres?.length" class="dwr__genres">
        <span v-for="g in game.genres" :key="g" class="dwr__genre">{{ g }}</span>
      </div>
      <div class="dwr__meta">
        <span
          v-if="game.price"
          class="dwr__up"
          :class="game.price.free ? 'dwr__up--free' : 'dwr__up--price'"
        >
          <template v-if="game.price.free">{{ tt("Ücretsiz") }}</template>
          <template v-else>
            <b v-if="game.price.discount" class="dwr__disc">-%{{ game.price.discount }}</b>
            {{ game.price.text }}
          </template>
        </span>
        <span v-else class="dwr__up">
          {{ game.delta == null ? tt("Yeni giriş") : `▲ ${game.delta}` }}
        </span>
        <span v-if="game.lastWeekRank > 0" class="dwr__rank">
          {{ isEnglish() ? `Last week #${game.lastWeekRank} → now #${game.rank}` : `Geçen hafta ${game.lastWeekRank}. → şimdi ${game.rank}.` }}
        </span>
        <span v-if="game.siteCount" class="dwr__site">
          <v-icon icon="mdi-account-group-outline" size="14" />
          {{ isEnglish() ? `${game.siteCount} played on npmrungame` : `npmrungame'de ${game.siteCount} kişi oynadı` }}
        </span>
      </div>
    </div>

    <div class="dwr__side">
      <span v-if="game.current != null" class="dwr__live">
        <span class="dwr__dot" aria-hidden="true" />
        <span class="dwr__live-n">{{ nfk(game.current) }}</span>
        <span class="dwr__live-l">{{ tt("şu an oynuyor") }}</span>
      </span>
      <span class="dwr__more">
        {{ tt("Dünya listesi") }}
        <v-icon icon="mdi-arrow-right" size="16" />
      </span>
    </div>
  </NuxtLink>

  <slot v-else />
</template>

<style scoped>
.dwr {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  min-height: clamp(320px, 42vw, 520px);
  padding: clamp(1.4rem, 3.4vw, 2.6rem);
  background: #0a0e17;
  border-radius: 1.6rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  text-decoration: none;
  margin: 0 0 1.35rem;
  box-shadow: 0 20px 50px rgb(0 0 0 / calc(0.35 * var(--sh)));
  transition: transform 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
}
.dwr:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.5) var(--gk), rgb(37 99 235 / 0.5));
  box-shadow: 0 16px 40px rgb(0 0 0 / calc(0.4 * var(--sh)));
}
.dwr__bg {
  position: absolute;
  inset: 0;
  z-index: -2;
  background-size: cover;
  background-position: center 35%;
  transform: scale(1.02);
  filter: saturate(1.12) brightness(1.08);
  transition: transform 0.6s ease;
}
.dwr:hover .dwr__bg {
  transform: scale(1.07);
}
.dwr__vid {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transform: scale(1.02);
  filter: saturate(1.08) brightness(1.02);
  transition: opacity 0.7s ease, transform 0.6s ease;
}
.dwr__vid.is-on {
  opacity: 1;
}
.dwr:hover .dwr__vid.is-on {
  transform: scale(1.06);
}
.dwr__probe {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.dwr__veil {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(90deg, rgba(6, 9, 16, 0.78) 0%, rgba(6, 9, 16, 0.32) 38%, transparent 65%),
    linear-gradient(0deg, rgba(6, 9, 16, 0.82) 0%, rgba(6, 9, 16, 0.2) 38%, transparent 60%);
}
.dwr__body {
  min-width: 0;
}
.dwr__page {
  /* sayfa başlığı yalnızca ekran okuyucular için */
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.dwr__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0 0 0.35rem;
  font-size: 0.75rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: color-mix(in oklab, #fdba74 var(--ck), #895200);
}
.dwr__fire {
  color: color-mix(in oklab, #fb923c var(--ck), #924b00);
}
.dwr__title {
  margin: 0 0 0.55rem;
  font-size: clamp(1.9rem, 4.8vw, 3.5rem);
  font-weight: 900;
  line-height: 1.08;
  letter-spacing: -0.01em;
  text-shadow: 0 3px 18px rgb(0 0 0 / calc(0.65 * var(--sh)));
}
.dwr__genres {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0 0 0.7rem;
}
.dwr__genre {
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
.dwr__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}
.dwr__up {
  font-size: 0.8rem;
  font-weight: 800;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: rgba(6, 78, 59, 0.9);
  color: #6ee7b7;
}
.dwr__up--price {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  background: rgb(10 14 23 / 0.6);
  border: 1px solid rgb(255 255 255 / 0.16);
  color: #fff;
  backdrop-filter: blur(8px);
}
.dwr__disc {
  font-weight: 900;
  font-size: 0.72rem;
  color: #052e16;
  background: #4ade80;
  padding: 0.05rem 0.38rem;
  border-radius: 6px;
}
.dwr__rank,
.dwr__site {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.25rem 0.6rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  backdrop-filter: blur(8px);
  color: color-mix(in oklab, rgba(232, 238, 247, 0.9) var(--tn), rgb(11 18 32 / 1));
}
.dwr__site {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}
.dwr__side {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.6rem;
}
.dwr__live {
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
.dwr__live-n {
  font-size: 1.15rem;
  font-weight: 900;
  line-height: 1;
}
.dwr__live-l {
  font-size: 0.66rem;
  font-weight: 700;
  opacity: 0.82;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.dwr__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #f87171;
  animation: dwr-pulse 1.4s ease-out infinite;
}
.dwr__more {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  font-weight: 800;
  padding: 0.6rem 1rem;
  border-radius: 0.9rem;
  color: #fff;
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.95), rgba(16, 185, 129, 0.9));
  box-shadow: 0 8px 22px rgb(0 0 0 / 0.3);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.dwr:hover .dwr__more {
  transform: translateY(-1px);
  box-shadow: 0 12px 28px rgb(0 0 0 / 0.42);
  color: #fff;
}
@keyframes dwr-pulse {
  0% { box-shadow: 0 0 0 0 rgba(248, 113, 113, 0.75); }
  70% { box-shadow: 0 0 0 7px rgba(248, 113, 113, 0); }
  100% { box-shadow: 0 0 0 0 rgba(248, 113, 113, 0); }
}

/* iskelet */
.dwr--sk {
  flex-direction: column;
  align-items: flex-start;
  justify-content: flex-end;
  gap: 0.55rem;
  border-color: rgb(var(--ink) / 0.08);
  background: linear-gradient(135deg, color-mix(in srgb, #131c2b var(--dk), #fff), color-mix(in srgb, #0c121d var(--dk), #fff));
}
.dwr__sk {
  display: block;
  border-radius: 8px;
  background: linear-gradient(100deg, rgb(var(--ink) / 0.05) 30%, rgba(251,146,60,0.16) 50%, rgb(var(--ink) / 0.05) 70%);
  background-size: 200% 100%;
  animation: dwr-shimmer 1.4s linear infinite;
}
.dwr__sk--chip { width: 12rem; height: 0.9rem; }
.dwr__sk--title { width: min(26rem, 70%); height: 2.8rem; }
.dwr__sk--sub { width: min(16rem, 50%); height: 1.4rem; border-radius: 999px; }
@keyframes dwr-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

@media (max-width: 640px) {
  .dwr {
    flex-direction: column;
    align-items: flex-start;
  }
  .dwr__side {
    flex-direction: row;
    align-items: center;
    width: 100%;
    justify-content: space-between;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dwr__dot, .dwr__sk { animation: none; }
}
</style>
