<script setup lang="ts">
import {
  SITE_NAME,
  SITE_URL,
  buildPageUrl,
} from "~/utils/siteSeo";
import store from "~/store/store";

definePageMeta({
  layout: false,
});

/** Giriş yapmışsa "Başla" yerine "Panele dön" (SSR uyumsuzluğu olmasın diye mount sonrası) */
const _store = store();
const mounted = ref(false);
onMounted(() => {
  mounted.value = true;
});
const signedIn = computed(() => mounted.value && !!_store.user?.uid);

type MpPlayer = {
  uid: string;
  name: string;
  photo: string | null;
  hours: number;
};
type MpGame = {
  appId: number;
  name: string;
  header: string;
  hero: string;
  totalHours: number;
  playerCount: number;
  players: MpPlayer[];
};
type MpPayload = {
  playersCounted: number;
  totalHours: number;
  generatedAt: string;
  games: MpGame[];
};

const { data, pending, error } = await useFetch<MpPayload>("/api/most-played", {
  key: "most-played",
  server: true,
  // Sayfa hemen açılsın, veri gelene kadar skeleton görünsün (SSR'da veri HTML'e gömülür)
  lazy: true,
});

const games = computed(() => data.value?.games || []);
const top = computed(() => games.value[0] || null);
const rest = computed(() => games.value.slice(1));
const heroShots = computed(() => games.value.slice(0, 5));

const nf = (n: number) => n.toLocaleString("tr-TR");

/* ── Canlı banner: Steam'in 1 numarası; yoksa listemizdeki en kalabalık oyun ── */
type LiveTop = {
  appId: number;
  name: string;
  current: number;
  peakToday: number | null;
  hero: string;
  header: string;
  source: "steam" | "list";
};
const liveTop = ref<LiveTop | null>(null);
const liveHeroFailed = ref(false);
const liveShown = ref(0);
let liveRaf = 0;

async function loadLiveTop() {
  const res = await $fetch<{
    game: (Omit<LiveTop, "source" | "peakToday"> & { peakToday: number }) | null;
  }>("/api/steam/top-live").catch(() => null);
  if (res?.game) {
    liveTop.value = { ...res.game, source: "steam" };
    return;
  }
  // Yedek: en çok oynananlar listemizdeki oyunların anlık oyuncu sayıları
  const list = games.value.slice(0, 30);
  if (!list.length) return;
  const counts = await $fetch<{ players: Record<string, number | null> }>(
    "/api/steam/current-players",
    { query: { appIds: list.map((g) => g.appId).join(",") } },
  ).catch(() => null);
  let best: MpGame | null = null;
  let bestN = 0;
  for (const g of list) {
    const n = counts?.players?.[String(g.appId)] || 0;
    if (n > bestN) {
      best = g;
      bestN = n;
    }
  }
  if (best) {
    liveTop.value = {
      appId: best.appId,
      name: best.name,
      current: bestN,
      peakToday: null,
      hero: best.hero,
      header: best.header,
      source: "list",
    };
  }
}
// Sayı sayarak yükselsin
watch(liveTop, (t) => {
  if (!t || !import.meta.client) return;
  cancelAnimationFrame(liveRaf);
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    liveShown.value = t.current;
    return;
  }
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / 1400);
    liveShown.value = Math.round(t.current * (1 - Math.pow(1 - p, 3)));
    if (p < 1) liveRaf = requestAnimationFrame(step);
  };
  liveRaf = requestAnimationFrame(step);
});
onMounted(() => {
  // Liste lazy gelir; yedek yol listeye ihtiyaç duyarsa onu bekle
  if (games.value.length) void loadLiveTop();
  else {
    const stop = watch(games, (g) => {
      if (g.length) {
        stop();
        void loadLiveTop();
      }
    });
    // Liste hiç gelmese de Steam'in 1 numarası gösterilsin
    setTimeout(() => {
      if (!liveTop.value) void loadLiveTop();
    }, 2500);
  }
});
onBeforeUnmount(() => cancelAnimationFrame(liveRaf));

/** Oyuncunun payı: o oyunun en çok oynayanına göre çubuk genişliği */
function barPct(g: MpGame, p: MpPlayer) {
  const max = g.players[0]?.hours || 1;
  return Math.max(6, Math.round((p.hours / max) * 100));
}

/** Kapak yüklenemezse sırayla hero → kapsül → yer tutucu */
const coverStage = reactive<Record<number, number>>({});
function coverOf(g: MpGame) {
  const stage = coverStage[g.appId] || 0;
  if (stage === 0) return g.header;
  if (stage === 1) return g.hero;
  if (stage === 2)
    return `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/capsule_616x353.jpg`;
  return "";
}
function coverFailed(g: MpGame) {
  coverStage[g.appId] = (coverStage[g.appId] || 0) + 1;
}

const title = "En Çok Oynanan Oyunlar – Kim Kaç Saat Oynadı? | npmrungame";
const description = computed(() => {
  const t = top.value;
  const lead = t
    ? `En çok oynanan oyun ${t.name}: ${nf(t.totalHours)} saat. `
    : "";
  return `${lead}npmrungame oyuncularının Steam'de en çok oynadığı oyunlar ve kim kaç saat oynadı — Counter-Strike 2, ARC Raiders, Elden Ring ve daha fazlası.`;
});

useSeoMeta({
  title,
  description,
  robots: "index, follow",
  ogTitle: title,
  ogDescription: description,
  ogType: "website",
  ogUrl: buildPageUrl("/en-cok-oynananlar"),
  ogSiteName: SITE_NAME,
  twitterCard: "summary_large_image",
  twitterTitle: title,
  twitterDescription: description,
  ogImage: () => top.value?.hero || `${SITE_URL}/og-image-v3.jpg`,
  twitterImage: () => top.value?.hero || `${SITE_URL}/og-image-v3.jpg`,
});

useHead(() => ({
  link: [{ rel: "canonical", href: buildPageUrl("/en-cok-oynananlar") }],
  script: games.value.length
    ? [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: "npmrungame — En çok oynanan oyunlar",
            description: description.value,
            url: buildPageUrl("/en-cok-oynananlar"),
            numberOfItems: games.value.length,
            itemListElement: games.value.slice(0, 20).map((g, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: `${g.name} — ${g.totalHours} saat`,
              image: g.header,
            })),
          }),
        },
      ]
    : [],
}));
</script>

<template>
  <div class="mp">
    <div class="mp__bg" aria-hidden="true">
      <img
        src="/media/misc/auth-bg.jpg"
        alt=""
        class="mp__bg-img"
        width="1920"
        height="1080"
      />
      <div class="mp__veil" />
    </div>

    <header class="mp__nav">
      <NuxtLink to="/" class="mp__brand" aria-label="npmrungame anasayfa">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="40"
          height="40"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="mp__nav-links" aria-label="Ana menü">
        <NuxtLink to="/kesfet">Keşfet</NuxtLink>
        <NuxtLink to="/hakkimizda" class="mp__hide-sm">Hakkımızda</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar" class="mp__active">
          En çok oynananlar
        </NuxtLink>
        <NuxtLink v-if="signedIn" to="/dashboard" class="mp__cta-sm">
          <v-icon icon="mdi-view-dashboard-outline" size="16" />
          Panele dön
        </NuxtLink>
        <NuxtLink v-else to="/basla" class="mp__cta-sm">
          <v-icon icon="mdi-rocket-launch" size="16" />
          Başla
        </NuxtLink>
      </nav>
    </header>

    <main class="mp__main">
      <header class="mp__hero">
        <div class="mp__hero-art" aria-hidden="true">
          <span
            v-for="g in heroShots"
            :key="g.appId"
            class="mp__hero-shot"
            :style="{ backgroundImage: `url(${g.hero})` }"
          />
        </div>
        <div class="mp__hero-copy">
          <p class="mp__eyebrow">
            <v-icon icon="mdi-fire" size="16" />
            Topluluk istatistiği
          </p>
          <h1>En çok oynananlar</h1>
          <p class="mp__lead">
            npmrungame oyuncuları hangi oyunda kaç saat geçirdi? Steam
            hesabını bağlayanların toplam oynama süreleriyle en çok oynanan
            oyunlar — kim hangi oyunda kaç saat harcadı, hepsi burada.
          </p>
          <div v-if="data && games.length" class="mp__stats">
            <span class="mp__stat">
              <v-icon icon="mdi-account-group-outline" size="16" />
              <b>{{ nf(data.playersCounted) }}</b> oyuncu
            </span>
            <span class="mp__stat">
              <v-icon icon="mdi-clock-outline" size="16" />
              <b>{{ nf(data.totalHours) }}</b> saat
            </span>
          </div>
        </div>
      </header>

      <a
        v-if="liveTop"
        class="mp__live"
        :href="`https://store.steampowered.com/app/${liveTop.appId}/`"
        target="_blank"
        rel="noopener"
      >
        <span
          class="mp__live-bg"
          :style="{
            backgroundImage: `url(${liveHeroFailed ? liveTop.header : liveTop.hero})`,
          }"
          aria-hidden="true"
        />
        <img
          v-if="!liveHeroFailed"
          :src="liveTop.hero"
          alt=""
          class="mp__live-probe"
          @error="liveHeroFailed = true"
        />
        <span class="mp__live-veil" aria-hidden="true" />
        <div class="mp__live-body">
          <p class="mp__live-eyebrow">
            <v-icon icon="mdi-steam" size="16" />
            {{
              liveTop.source === "steam"
                ? "Steam'de şu an en çok oynanan"
                : "Listemizde şu an en çok oynanan"
            }}
          </p>
          <h2 class="mp__live-title">{{ liveTop.name }}</h2>
          <div class="mp__live-meta">
            <span class="mp__live-chip">
              <span class="mp__live-chip-badge">
                <span class="mp__live-dot" aria-hidden="true" />
                Canlı
              </span>
              {{ nf(liveShown) }} kişi oynuyor
            </span>
            <span v-if="liveTop.peakToday" class="mp__live-peak">
              <v-icon icon="mdi-chart-line-variant" size="15" />
              Bugünün zirvesi {{ nf(liveTop.peakToday) }}
            </span>
          </div>
        </div>
        <img
          :src="liveTop.header"
          :alt="liveTop.name"
          class="mp__live-cover"
          loading="lazy"
        />
      </a>

      <div
        v-if="pending && !data"
        class="mp__skel"
        role="status"
        aria-label="Yükleniyor"
      >
        <section class="mp__top mp__skel-top">
          <div class="mp__skel-row">
            <span class="mp__sk mp__sk--rank" />
            <div class="mp__skel-col">
              <span class="mp__sk mp__sk--title" />
              <span class="mp__sk mp__sk--sub" />
            </div>
          </div>
          <div v-for="n in 5" :key="n" class="mp__skel-player">
            <span class="mp__sk mp__sk--av" />
            <span class="mp__sk mp__sk--name" />
            <span class="mp__sk mp__sk--bar" :style="{ width: `${100 - n * 14}%` }" />
          </div>
        </section>
        <div class="mp__grid">
          <article v-for="n in 4" :key="n" class="mp__card">
            <span class="mp__sk mp__sk--cover" />
            <div class="mp__card-body">
              <span class="mp__sk mp__sk--title mp__sk--title-sm" />
              <span class="mp__sk mp__sk--sub" />
              <div v-for="m in 2" :key="m" class="mp__skel-player">
                <span class="mp__sk mp__sk--av" />
                <span class="mp__sk mp__sk--name" />
                <span class="mp__sk mp__sk--bar" :style="{ width: `${90 - m * 25}%` }" />
              </div>
            </div>
          </article>
        </div>
      </div>
      <p v-else-if="error || !games.length" class="mp__state">
        Henüz yeterli veri yok. Steam hesabını bağlayıp profilini herkese açık
        yaparsan bu listede yer alırsın.
      </p>

      <template v-else>
        <!-- 1. sıra: büyük kart -->
        <section v-if="top" class="mp__top" aria-labelledby="mp-top-title">
          <div
            class="mp__top-bg"
            :style="{ backgroundImage: `url(${top.hero})` }"
            aria-hidden="true"
          />
          <div class="mp__top-body">
            <span class="mp__rank mp__rank--gold">1</span>
            <div class="mp__top-head">
              <h2 id="mp-top-title">{{ top.name }}</h2>
              <p class="mp__top-sub">
                <b>{{ nf(top.totalHours) }}</b> saat ·
                {{ top.playerCount }} oyuncu
              </p>
            </div>
          </div>
          <ul class="mp__players mp__players--top">
            <li v-for="p in top.players" :key="p.uid" class="mp__player">
              <NuxtLink :to="`/oyuncu/${p.uid}`" class="mp__player-link">
                <img
                  v-if="p.photo"
                  :src="p.photo"
                  alt=""
                  class="mp__av"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span v-else class="mp__av mp__av--fb">{{
                  p.name.slice(0, 1)
                }}</span>
                <span class="mp__player-name">{{ p.name }}</span>
                <span class="mp__bar" aria-hidden="true">
                  <i :style="{ width: `${barPct(top, p)}%` }" />
                </span>
                <span class="mp__player-hours">{{ nf(p.hours) }} sa</span>
              </NuxtLink>
            </li>
          </ul>
        </section>

        <!-- 2. ve sonrası -->
        <ol class="mp__grid" start="2">
          <li v-for="(g, i) in rest" :key="g.appId" class="mp__card">
            <div class="mp__card-cover">
              <img
                v-if="coverOf(g)"
                :key="`${g.appId}-${coverStage[g.appId] || 0}`"
                :src="coverOf(g)"
                :alt="`${g.name} kapak görseli`"
                loading="lazy"
                @error="coverFailed(g)"
              />
              <div v-else class="mp__card-ph" aria-hidden="true">
                <v-icon icon="mdi-gamepad-variant-outline" size="44" />
              </div>
              <span class="mp__rank">{{ i + 2 }}</span>
            </div>
            <div class="mp__card-body">
              <h3>{{ g.name }}</h3>
              <p class="mp__card-sub">
                <b>{{ nf(g.totalHours) }}</b> saat ·
                {{ g.playerCount }} oyuncu
              </p>
              <ul class="mp__players">
                <li v-for="p in g.players" :key="p.uid" class="mp__player">
                  <NuxtLink :to="`/oyuncu/${p.uid}`" class="mp__player-link">
                    <img
                      v-if="p.photo"
                      :src="p.photo"
                      alt=""
                      class="mp__av"
                      loading="lazy"
                      referrerpolicy="no-referrer"
                    />
                    <span v-else class="mp__av mp__av--fb">{{
                      p.name.slice(0, 1)
                    }}</span>
                    <span class="mp__player-name">{{ p.name }}</span>
                    <span class="mp__bar" aria-hidden="true">
                      <i :style="{ width: `${barPct(g, p)}%` }" />
                    </span>
                    <span class="mp__player-hours">{{ nf(p.hours) }} sa</span>
                  </NuxtLink>
                </li>
              </ul>
            </div>
          </li>
        </ol>

        <section v-if="!signedIn" class="mp__join">
          <div>
            <h2>Sen de listeye gir</h2>
            <p>
              Steam hesabını bağla, profilini herkese açık yap; oynama
              sürelerin otomatik olarak buraya yansısın.
            </p>
          </div>
          <NuxtLink to="/basla" class="mp__join-btn">
            <v-icon icon="mdi-rocket-launch" size="18" />
            Ücretsiz başla
          </NuxtLink>
        </section>
      </template>
    </main>
  </div>
</template>

<style scoped>
.mp {
  --mp-accent: #34d399;
  --mp-muted: #a3b1c2;
  --mp-line: rgba(255, 255, 255, 0.1);
  position: relative;
  min-height: 100vh;
  color: #e8eef7;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}

.mp__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
}
.mp__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.mp__veil {
  position: absolute;
  inset: 0;
  background: rgba(5, 9, 16, 0.9);
}

.mp__nav {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: 1180px;
  margin: 0 auto;
  padding: 1rem 1.25rem;
}
.mp__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: inherit;
  text-decoration: none;
  font-weight: 800;
}
.mp__brand img {
  border-radius: 50%;
}
.mp__nav-links {
  display: flex;
  align-items: center;
  gap: 1.1rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.mp__nav-links a {
  color: var(--mp-muted);
  text-decoration: none;
  font-weight: 700;
  font-size: 0.9rem;
}
.mp__nav-links a:hover,
.mp__nav-links a.mp__active {
  color: #fff;
}
.mp__cta-sm {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  background: linear-gradient(135deg, #34d399, #10b981);
  color: #04130d !important;
}
@media (max-width: 640px) {
  .mp__hide-sm {
    display: none;
  }
}

.mp__main {
  position: relative;
  z-index: 1;
  max-width: 1180px;
  margin: 0 auto;
  padding: 0.25rem 1.25rem 4rem;
}

/* ── Canlı banner (Steam'in 1 numarası) ── */
.mp__live {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
  margin-top: 1.25rem;
  padding: 1.6rem 1.75rem;
  min-height: 11rem;
  border-radius: 1.4rem;
  border: 1px solid rgba(239, 68, 68, 0.35);
  background: #0b0d14;
  color: #fff;
  text-decoration: none;
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.35);
  transition:
    transform 0.2s ease,
    border-color 0.2s ease;
}
.mp__live:hover {
  transform: translateY(-2px);
  border-color: rgba(239, 68, 68, 0.6);
}
.mp__live-bg {
  position: absolute;
  inset: 0;
  z-index: -2;
  background: center / cover no-repeat;
  transform: scale(1.03);
  transition: transform 0.6s ease;
}
.mp__live:hover .mp__live-bg {
  transform: scale(1.07);
}
.mp__live-probe {
  display: none;
}
.mp__live-veil {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(90deg, rgba(8, 8, 14, 0.94) 0%, rgba(8, 8, 14, 0.75) 45%, rgba(8, 8, 14, 0.35) 100%),
    radial-gradient(60% 120% at 0% 100%, rgba(239, 68, 68, 0.22), transparent 70%);
}
.mp__live-body {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-width: 0;
}
.mp__live-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.74rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #fca5a5;
}
.mp__live-title {
  margin: 0;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(1.6rem, 4vw, 2.6rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.05;
}
.mp__live-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem 1rem;
}
.mp__live-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.38rem 0.95rem 0.38rem 0.75rem;
  border-radius: 999px;
  background: #ef4444;
  box-shadow: 0 6px 18px rgb(239 68 68 / 0.35);
  font-size: 0.9rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.mp__live-chip-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding-right: 0.55rem;
  border-right: 1px solid rgb(255 255 255 / 0.4);
  font-size: 0.7rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.mp__live-dot {
  width: 0.48rem;
  height: 0.48rem;
  border-radius: 999px;
  background: #fff;
  animation: mp-live-blink 1.4s ease-in-out infinite;
}
@keyframes mp-live-blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
.mp__live-peak {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: rgba(226, 232, 240, 0.8);
}
.mp__live-cover {
  flex-shrink: 0;
  width: min(30%, 17rem);
  aspect-ratio: 460 / 215;
  object-fit: cover;
  border-radius: 0.9rem;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.5);
}
@media (max-width: 640px) {
  .mp__live {
    padding: 1.25rem;
  }
  .mp__live-cover {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .mp__live-dot {
    animation: none;
  }
  .mp__live,
  .mp__live-bg {
    transition: none;
  }
}

/* ── Banner ── */
.mp__hero {
  position: relative;
  overflow: hidden;
  min-height: 15rem;
  padding: 2.2rem 1.75rem 2.1rem;
  border-radius: 1.6rem;
  border: 1px solid rgba(52, 211, 153, 0.25);
  background: #060b12;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
}
.mp__hero-art {
  position: absolute;
  inset: 0;
  display: flex;
  gap: 6px;
  margin: 0 -3rem 0 -1rem;
}
.mp__hero-shot {
  flex: 1 1 0;
  min-width: 0;
  background-size: cover;
  background-position: center;
  transform: skewX(-12deg) scale(1.05);
  opacity: 0.85;
  animation: mp-pan 24s ease-in-out infinite alternate;
}
.mp__hero-shot:nth-child(2) { animation-delay: -5s; }
.mp__hero-shot:nth-child(3) { animation-delay: -10s; }
.mp__hero-shot:nth-child(4) { animation-delay: -15s; }
.mp__hero-shot:nth-child(5) { animation-delay: -20s; }
@keyframes mp-pan {
  from { background-position: 35% 50%; }
  to { background-position: 65% 50%; }
}
.mp__hero-art::after {
  content: "";
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      90deg,
      rgba(5, 12, 12, 0.96) 0%,
      rgba(5, 12, 12, 0.85) 38%,
      rgba(5, 12, 12, 0.4) 75%,
      rgba(5, 12, 12, 0.55) 100%
    ),
    linear-gradient(0deg, rgba(5, 12, 12, 0.7), transparent 45%);
}
.mp__hero-copy {
  position: relative;
  z-index: 1;
  max-width: 40rem;
}
.mp__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.72rem;
  font-weight: 850;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--mp-accent);
}
.mp__hero h1 {
  margin: 0.5rem 0 0;
  font-size: clamp(2.2rem, 7vw, 4rem);
  font-weight: 900;
  letter-spacing: -0.05em;
  line-height: 0.98;
  background: linear-gradient(180deg, #fff 20%, #a7f3d0 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.mp__lead {
  margin: 0.9rem 0 0;
  color: var(--mp-muted);
  font-size: 0.98rem;
  line-height: 1.55;
  font-weight: 550;
}
.mp__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1.1rem;
}
.mp__stat {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(52, 211, 153, 0.32);
  background: rgba(5, 12, 12, 0.6);
  backdrop-filter: blur(8px);
  font-size: 0.8rem;
  font-weight: 700;
  color: #d1fae5;
}
.mp__stat b {
  font-weight: 900;
  color: #fff;
}

.mp__state {
  margin: 2.5rem 0;
  text-align: center;
  color: var(--mp-muted);
}

/* ── Skeleton ── */
.mp__top.mp__skel-top::before {
  display: none;
}
.mp__skel-row {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.mp__skel-col {
  display: grid;
  gap: 0.5rem;
  flex: 1;
}
.mp__skel-player {
  display: grid;
  grid-template-columns: auto 8rem minmax(0, 1fr);
  align-items: center;
  gap: 0.6rem;
  margin-top: 0.55rem;
}
.mp__sk {
  display: block;
  border-radius: 0.6rem;
  background: linear-gradient(
    100deg,
    rgba(255, 255, 255, 0.05) 30%,
    rgba(52, 211, 153, 0.14) 50%,
    rgba(255, 255, 255, 0.05) 70%
  );
  background-size: 220% 100%;
  animation: mp-shimmer 1.4s linear infinite;
}
@keyframes mp-shimmer {
  from { background-position: 120% 0; }
  to { background-position: -120% 0; }
}
.mp__sk--rank { width: 3.2rem; height: 3.2rem; flex-shrink: 0; }
.mp__sk--title { width: min(18rem, 70%); height: 1.8rem; }
.mp__sk--title-sm { height: 1.2rem; width: min(12rem, 60%); }
.mp__sk--sub { width: 8rem; height: 0.8rem; margin-top: 0.4rem; }
.mp__sk--av { width: 1.7rem; height: 1.7rem; border-radius: 50%; }
.mp__sk--name { height: 0.8rem; width: 100%; }
.mp__sk--bar { height: 0.5rem; border-radius: 999px; }
.mp__sk--cover {
  width: 100%;
  aspect-ratio: 460 / 215;
  border-radius: 0;
}
@media (prefers-reduced-motion: reduce) {
  .mp__sk { animation: none; }
}

/* ── 1. sıra ── */
.mp__top {
  position: relative;
  overflow: hidden;
  margin-top: 1.25rem;
  padding: 1.4rem 1.4rem 1.2rem;
  border-radius: 1.4rem;
  border: 1px solid rgba(251, 191, 36, 0.35);
  background: #0b1018;
}
.mp__top-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center 20%;
  opacity: 0.4;
}
.mp__top::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 1;
  background: linear-gradient(
    90deg,
    rgba(8, 12, 18, 0.95),
    rgba(8, 12, 18, 0.7) 60%,
    rgba(8, 12, 18, 0.85)
  );
}
.mp__top-body,
.mp__players--top {
  position: relative;
  z-index: 2;
}
.mp__top-body {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.mp__top-head h2 {
  margin: 0;
  font-size: clamp(1.4rem, 4vw, 2.2rem);
  font-weight: 900;
  letter-spacing: -0.03em;
}
.mp__top-sub,
.mp__card-sub {
  margin: 0.25rem 0 0;
  color: var(--mp-muted);
  font-weight: 650;
  font-size: 0.9rem;
}
.mp__top-sub b,
.mp__card-sub b {
  color: #fbbf24;
  font-size: 1.25em;
  font-weight: 900;
}

.mp__rank {
  display: inline-grid;
  place-items: center;
  min-width: 2.1rem;
  height: 2.1rem;
  padding: 0 0.4rem;
  border-radius: 0.7rem;
  background: rgba(5, 12, 12, 0.82);
  border: 1px solid var(--mp-line);
  font-weight: 900;
  font-size: 1rem;
}
.mp__rank--gold {
  min-width: 3.2rem;
  height: 3.2rem;
  font-size: 1.7rem;
  color: #fbbf24;
  border-color: rgba(251, 191, 36, 0.5);
}

/* ── Oyuncu satırları ── */
.mp__players {
  list-style: none;
  margin: 0.9rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
}
.mp__player-link {
  display: grid;
  grid-template-columns: auto minmax(0, 9rem) minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.3rem 0.45rem;
  border-radius: 0.7rem;
  color: inherit;
  text-decoration: none;
}
.mp__player-link:hover {
  background: rgba(255, 255, 255, 0.06);
}
.mp__av {
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.mp__av--fb {
  display: inline-grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.2);
  color: #6ee7b7;
  font-size: 0.75rem;
  font-weight: 800;
  text-transform: uppercase;
}
.mp__player-name {
  font-size: 0.85rem;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mp__bar {
  height: 0.5rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}
.mp__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #10b981, #34d399);
}
.mp__player-hours {
  min-width: 4rem;
  text-align: right;
  font-size: 0.85rem;
  font-weight: 850;
  color: #6ee7b7;
  font-variant-numeric: tabular-nums;
}

/* ── Kartlar ── */
.mp__grid {
  list-style: none;
  margin: 1rem 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}
@media (max-width: 860px) {
  .mp__grid {
    grid-template-columns: 1fr;
  }
}
.mp__card {
  overflow: hidden;
  border-radius: 1.2rem;
  border: 1px solid var(--mp-line);
  background: rgba(12, 18, 32, 0.82);
  backdrop-filter: blur(8px);
}
.mp__card-cover {
  position: relative;
  aspect-ratio: 460 / 215;
  background: #0a0f18;
}
.mp__card-cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.mp__card-ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: rgba(52, 211, 153, 0.5);
  background:
    radial-gradient(circle at 30% 20%, rgba(16, 185, 129, 0.25), transparent 60%),
    linear-gradient(135deg, #0f1a2b, #0a0f18);
}
.mp__card-cover::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, rgba(12, 18, 32, 0.9), transparent 55%);
}
.mp__card-cover .mp__rank {
  position: absolute;
  top: 0.7rem;
  left: 0.7rem;
  z-index: 1;
}
.mp__card-body {
  padding: 0.9rem 1rem 1rem;
}
.mp__card-body h3 {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}

@media (max-width: 560px) {
  .mp__player-link {
    grid-template-columns: auto minmax(0, 1fr) auto;
  }
  .mp__bar {
    display: none;
  }
}

/* ── CTA ── */
.mp__join {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-top: 1.5rem;
  padding: 1.3rem 1.4rem;
  border-radius: 1.2rem;
  border: 1px solid rgba(52, 211, 153, 0.3);
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(8, 12, 18, 0.7));
}
.mp__join h2 {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 850;
}
.mp__join p {
  margin: 0.3rem 0 0;
  color: var(--mp-muted);
  font-size: 0.9rem;
  max-width: 34rem;
}
.mp__join-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.65rem 1.2rem;
  border-radius: 999px;
  background: linear-gradient(135deg, #34d399, #10b981);
  color: #04130d;
  font-weight: 850;
  text-decoration: none;
}

@media (prefers-reduced-motion: reduce) {
  .mp__hero-shot {
    animation: none;
  }
}
</style>
