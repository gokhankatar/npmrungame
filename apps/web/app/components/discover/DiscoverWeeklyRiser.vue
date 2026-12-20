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
};

const game = ref<TrendGame | null>(null);
const loaded = ref(false);
const heroOk = ref(true);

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

onMounted(async () => {
  try {
    const res = await sharedFetch<{ risers?: TrendGame[] }>("/api/trending", {}, { ttlMs: 300_000 });
    game.value = res?.risers?.[0] || null;
  } catch {
    game.value = null;
  } finally {
    loaded.value = true;
  }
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
      :style="{ backgroundImage: `url(${game.shot || (heroOk ? hero : header)})` }"
      aria-hidden="true"
    />
    <img v-if="!game.shot && heroOk" :src="hero" alt="" class="dwr__probe" @error="heroOk = false" />
    <span class="dwr__veil" aria-hidden="true" />

    <div class="dwr__body">
      <h1 v-if="pageTitle" class="dwr__page">{{ pageTitle }}</h1>
      <p class="dwr__eyebrow">
        <v-icon icon="mdi-fire" size="16" class="dwr__fire" />
        {{ tt("Haftanın yükseleni · dünya geneli") }}
      </p>
      <h2 class="dwr__title">{{ game.name }}</h2>
      <div class="dwr__meta">
        <span class="dwr__up">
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
        {{ nfk(game.current) }} {{ tt("oynuyor") }}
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
  min-height: clamp(260px, 34vw, 380px);
  padding: clamp(1.2rem, 3vw, 2.2rem);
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
  margin: 0 0 0.6rem;
  font-size: clamp(1.8rem, 4.4vw, 3.2rem);
  font-weight: 900;
  line-height: 1.1;
  text-shadow: 0 3px 14px rgb(0 0 0 / calc(0.6 * var(--sh)));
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
  gap: 0.35rem;
  font-size: 0.72rem;
  font-weight: 800;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: rgba(220, 38, 38, 0.85);
  box-shadow: 0 3px 10px rgba(220, 38, 38, 0.35);
  white-space: nowrap;
}
.dwr__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #fff;
  animation: dwr-pulse 1.4s ease-out infinite;
}
.dwr__more {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.8rem;
  font-weight: 700;
  color: rgb(var(--ink) / calc(0.8 + var(--ia)));
}
.dwr:hover .dwr__more {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
@keyframes dwr-pulse {
  0% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.85); }
  70% { box-shadow: 0 0 0 7px rgba(255, 255, 255, 0); }
  100% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0); }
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
