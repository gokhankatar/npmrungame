<script setup lang="ts">
import GiftNavLink from "~/components/layout/GiftNavLink.vue";
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import { addListGame, getListDocs } from "~/utils/games/listStore";
import PublicNavMenu from "~/components/layout/PublicNavMenu.vue";
import {
  SITE_NAME,
  SITE_URL,
  buildPageUrl,
} from "~/utils/site/siteSeo";
import store from "~/store/store";
import { serverTimestamp } from "~/data/docs";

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

const nf = (n: number) => n.toLocaleString(dateLocale());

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

/* ── Dünyada bu hafta: ilk 20 + yükselenler (/api/trending, 1 sa önbellek) ── */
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
  position?: number;
};
const { data: trend, pending: trendPending } = await useFetch<{ top: TrendGame[]; risers: TrendGame[] }>(
  "/api/trending",
  { key: "trending", server: true, lazy: true },
);
const trendTop = computed(() => trend.value?.top || []);
const trendRisers = computed(() => trend.value?.risers || []);
/** Banner kolajı: görseli gerçekten yüklenen ilk 4 oyunun geniş kapağı */
const worldShots = ref<string[]>([]);
function probeImg(url: string) {
  return new Promise<boolean>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}
watch(
  () => trendTop.value.map((g) => g.appId).join(","),
  async () => {
    if (!import.meta.client || !trendTop.value.length) return;
    const out: string[] = [];
    for (const g of trendTop.value.slice(0, 10)) {
      if (out.length >= 4) break;
      const hero = `https://cdn.cloudflare.steamstatic.com/steam/apps/${g.appId}/library_hero.jpg`;
      if (await probeImg(hero)) out.push(`url(${hero})`);
    }
    worldShots.value = out;
  },
  { immediate: true },
);
const worldTop = computed(() => trendTop.value[0] || null);
const worldRiser = computed(() => trendRisers.value[0] || null);

const trendStoreImg = reactive<Record<number, string>>({});
function trendImg(appId: number, stage = 0) {
  if (stage >= 2) return trendStoreImg[appId] || "";
  return stage === 0
    ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`
    : `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;
}
const trendImgStage = reactive<Record<number, number>>({});
async function trendImgFail(appId: number) {
  const next = (trendImgStage[appId] || 0) + 1;
  if (next === 2) {
    // Yeni oyunlar: mağazadaki hash'li görsel adresi
    const r = await $fetch<{ data?: Record<string, string> }>("/api/steam/store-images", {
      query: { appIds: appId },
    }).catch(() => null);
    const u = r?.data?.[String(appId)];
    if (u) trendStoreImg[appId] = u;
    else {
      trendImgStage[appId] = 3;
      return;
    }
  }
  trendImgStage[appId] = next;
}
// Sunucudan hazır gelen görseller hydration'dan önce hata verirse @error kaçar → açılışta kontrol et
onMounted(() => {
  const seen = new Set<number>();
  document.querySelectorAll<HTMLImageElement>("img[data-trend-img]").forEach((img) => {
    const id = Number(img.dataset.trendImg);
    if (!id || seen.has(id) || !img.complete || img.naturalWidth > 0 || !img.currentSrc) return;
    seen.add(id);
    if (!trendImgStage[id]) void trendImgFail(id);
  });
});
function deltaLabel(g: TrendGame) {
  if (g.delta == null) return tt("Yeni");
  if (g.delta > 0) return `▲ ${g.delta}`;
  if (g.delta < 0) return `▼ ${-g.delta}`;
  return tt("= Aynı");
}
function deltaClass(g: TrendGame) {
  if (g.delta == null) return "mp__delta--new";
  if (g.delta > 0) return "mp__delta--up";
  if (g.delta < 0) return "mp__delta--down";
  return "mp__delta--same";
}
const nfc = (n: number | null) => (n == null ? "—" : n.toLocaleString(dateLocale()));
/** 343.511 → "343 B", 1.216.964 → "1,2 Mn" */
const compactFmt = new Intl.NumberFormat(dateLocale(), { notation: "compact", maximumFractionDigits: 1 });
const nfk = (n: number | null) => (n == null ? "—" : compactFmt.format(n));
function deltaTitle(g: TrendGame) {
  if (g.delta == null) return tt("Bu hafta ilk 100'e yeni girdi");
  if (g.delta === 0) return tt(`Geçen hafta da {0}. sıradaydı`, [g.lastWeekRank]);
  return tt(`Geçen hafta {0}. sıradaydı`, [g.lastWeekRank]);
}
function riserRankTitle(g: TrendGame) {
  return g.lastWeekRank
    ? tt(`Geçen hafta {0}. sıradaydı, şimdi {1}.`, [g.lastWeekRank, g.rank])
    : tt("Bu hafta ilk 100'e girdi");
}
function siteTip(g: TrendGame) {
  const names = g.siteNames || [];
  if (!names.length) return tt(`{0} oyuncu bu oyunu oynadı`, [g.siteCount || 0]);
  const more = (g.siteCount || 0) - names.length;
  return names.join(", ") + (more > 0 ? tt(` ve {0} kişi daha`, [more]) : "");
}

/* Giriş yapan: "Sende var" (Steam kütüphanesi) + radar ekleme */
const ownedIds = ref<Set<number>>(new Set());
const radarIds = ref<Set<number>>(new Set());
const radarBusy = ref<number | null>(null);
const radarToast = ref("");
async function loadMine() {
  const uid = String(_store.user?.uid || "");
  if (!uid) return;
  const sid = String(_store.user?.steamId || "").trim();
  if (/^\d{17}$/.test(sid)) {
    const res = await $fetch<{ data?: { games?: Array<{ appId: number }> } }>(
      "/api/steam/owned-games",
      { query: { steamId: sid } },
    ).catch(() => null);
    ownedIds.value = new Set((res?.data?.games || []).map((g) => Number(g.appId)));
  }
  const { $db } = useNuxtApp();
  if (!$db) return;
  try {
    const snap = await getListDocs(uid, "upcoming_games");
    const ids = new Set<number>();
    snap.docs.forEach((d) => {
      const id = Number(d.data()?.steamAppId || 0);
      if (id) ids.add(id);
    });
    radarIds.value = ids;
  } catch {
    /* radar okunamazsa buton yine çalışır */
  }
}
watch(signedIn, (v) => v && void loadMine(), { immediate: true });

async function addToRadar(g: TrendGame) {
  const uid = String(_store.user?.uid || "");
  const { $db } = useNuxtApp();
  if (!uid || !$db || radarBusy.value || radarIds.value.has(g.appId)) return;
  radarBusy.value = g.appId;
  try {
    const header = trendImg(g.appId);
    await addListGame(uid, "upcoming_games", {
      id: `steam_${g.appId}`,
      name: g.name,
      steamAppId: g.appId,
      cover_image: header,
      background_image: header,
      headerUrl: header,
      coverUrls: [header, trendImg(g.appId, 1)],
      source: "trending_suggest",
      released: null,
      createdAt: serverTimestamp(),
    });
    radarIds.value = new Set([...radarIds.value, g.appId]);
    radarToast.value = tt(`{0} radarına eklendi`, [g.name]);
    setTimeout(() => (radarToast.value = ""), 2600);
  } catch {
    radarToast.value = tt("Radara eklenemedi, tekrar dene");
    setTimeout(() => (radarToast.value = ""), 2600);
  } finally {
    radarBusy.value = null;
  }
}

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

const title = tt("En Çok Oynanan Oyunlar – Kim Kaç Saat Oynadı? | npmrungame");
const description = computed(() => {
  const t = top.value;
  const lead = t
    ? tt(`En çok oynanan oyun {0}: {1} saat. `, [t.name, nf(t.totalHours)])
    : "";
  return tt(`{0}npmrungame oyuncularının Steam'de en çok oynadığı oyunlar ve kim kaç saat oynadı — Counter-Strike 2, ARC Raiders, Elden Ring ve daha fazlası.`, [lead]);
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
            name: tt("npmrungame — En çok oynanan oyunlar"),
            description: description.value,
            url: buildPageUrl("/en-cok-oynananlar"),
            numberOfItems: games.value.length,
            itemListElement: games.value.slice(0, 20).map((g, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: tt(`{0} — {1} saat`, [g.name, g.totalHours]),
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
      <CommonDailyBackdrop class="mp__bg-img" />
      <div class="mp__veil" />
    </div>

    <header class="mp__nav">
      <NuxtLink to="/" class="mp__brand" :aria-label="tt('npmrungame anasayfa')">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          width="40"
          height="40"
        />
        <span>npmrungame</span>
      </NuxtLink>
      <nav class="mp__nav-links pnm-desktop" :aria-label="tt('Ana menü')">
        <GiftNavLink chip />
        <SubtitleNavLink chip />
        <NuxtLink to="/kesfet">{{ tt("Keşfet") }}</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar" class="mp__active">
          {{ tt("En çok oynananlar") }}
        </NuxtLink>
        <NuxtLink v-if="signedIn" to="/dashboard" class="mp__cta-sm">
          <v-icon icon="mdi-view-dashboard-outline" size="16" />
          {{ tt("Panele dön") }}
        </NuxtLink>
        <NuxtLink v-else to="/basla" class="mp__cta-sm">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
      <PublicNavMenu />
    </header>

    <main class="mp__main">
      <h1 class="mp__sr">{{ tt("En çok oynananlar") }}</h1>

      <section
        v-if="trendTop.length || trendPending"
        id="dunyada"
        class="mp__world"
        aria-labelledby="mp-world-title"
      >
        <header class="mp__world-hero k-dark">
          <div class="mp__world-art" aria-hidden="true">
            <span
              v-for="(src, i) in worldShots"
              :key="`ws-${i}`"
              class="mp__world-shot"
              :style="{ backgroundImage: src }"
            />
          </div>
          <div class="mp__world-copy">
            <p class="mp__eyebrow">
              <v-icon icon="mdi-earth" size="16" />
              {{ tt("Dünya geneli") }}
            </p>
            <h2 id="mp-world-title">{{ tt("Dünyada bu hafta") }}</h2>
            <p class="mp__world-lead">
              {{ tt("Dünyada en çok oynanan oyunlar, anlık oyuncu sayıları ve geçen haftaya göre sıra değişimi — npmrungame'de kimlerin oynadığıyla birlikte.") }}
            </p>
            <div v-if="worldTop" class="mp__world-pills">
              <span class="mp__world-pill">
                <v-icon icon="mdi-crown" size="15" class="mp__world-pill-ico--gold" />
                {{ tt("1 numara") }} <b>{{ worldTop.name }}</b>
                <em><span class="mp__wlive" aria-hidden="true" />{{ nfk(worldTop.current) }} {{ tt("oynuyor") }}</em>
              </span>
              <span v-if="worldRiser" class="mp__world-pill">
                <v-icon icon="mdi-fire" size="15" class="mp__fire" />
                {{ tt("Haftanın yükseleni") }} <b>{{ worldRiser.name }}</b>
                <em class="mp__world-pill-up">{{ worldRiser.delta == null ? tt("Yeni giriş") : `▲ ${worldRiser.delta}` }}</em>
              </span>
            </div>
            <div v-else class="mp__world-pills">
              <span class="mp__sk mp__sk--pill" />
              <span class="mp__sk mp__sk--pill" />
            </div>
          </div>
        </header>

        <div v-if="trendPending && !trendTop.length" class="mp__risers" aria-busy="true">
          <h3 class="mp__world-h3">
            <v-icon icon="mdi-fire" size="18" class="mp__fire" />
            {{ tt("Yükselenler") }}
          </h3>
          <div class="mp__risers-rail">
            <div v-for="n in 4" :key="`rsk-${n}`" class="mp__riser mp__riser--sk">
              <span class="mp__sk mp__sk--chip" />
              <div>
                <span class="mp__sk mp__sk--title-sm" />
                <span class="mp__sk mp__sk--sub" />
              </div>
            </div>
          </div>
          <div class="mp__wlist mp__wlist--sk">
            <div v-for="n in 5" :key="`wsk-${n}`" class="mp__wrow">
              <span class="mp__sk mp__sk--rank-sm" />
              <span class="mp__sk mp__sk--cover-sm" />
              <span class="mp__sk mp__sk--sub" />
            </div>
          </div>
        </div>

        <div v-if="trendRisers.length" class="mp__risers">
          <h3 class="mp__world-h3">
            <v-icon icon="mdi-fire" size="18" class="mp__fire" />
            {{ tt("Yükselenler") }}
          </h3>
          <div class="mp__risers-rail">
            <article v-for="g in trendRisers" :key="`r-${g.appId}`" class="mp__riser k-dark">
              <img
                v-if="(trendImgStage[g.appId] || 0) < 3"
                :key="`ri-${g.appId}-${trendImgStage[g.appId] || 0}`"
                class="mp__riser-bg"
                :src="trendImg(g.appId, trendImgStage[g.appId] || 0)"
                alt=""
                loading="lazy"
                :data-trend-img="g.appId"
                @error="trendImgFail(g.appId)"
              />
              <span class="mp__riser-veil" aria-hidden="true" />
              <span class="mp__delta mp__delta--big" :class="deltaClass(g)">
                {{ g.delta == null ? tt("Yeni giriş") : `▲ ${g.delta}` }}
              </span>
              <strong class="mp__riser-name" :title="g.name">{{ g.name }}</strong>
              <div class="mp__riser-foot">
                <span
                  class="mp__riser-rank"
                  :title="riserRankTitle(g)"
                >
                  {{ g.lastWeekRank ? `${g.lastWeekRank}. → ${g.rank}.` : tt(`{0}. sıra`, [g.rank]) }}
                </span>
                <span v-if="g.current != null" class="mp__riser-live" :title="tt(`Şu an {0} kişi oynuyor`, [nfc(g.current)])">
                  <span class="mp__riser-dot" aria-hidden="true" />
                  {{ nfk(g.current) }} {{ tt("oynuyor") }}
                </span>
              </div>
            </article>
          </div>
        </div>

        <h3 class="mp__world-h3">
          <v-icon icon="mdi-trophy-outline" size="18" />
          {{ tt("En çok oynanan 20") }}
        </h3>
        <ol class="mp__wlist" :class="{ 'mp__wlist--guest': !signedIn }">
          <li
            v-for="g in trendTop"
            :key="`t-${g.appId}`"
            class="mp__wrow"
            :class="{ 'mp__wrow--same': g.delta === 0 }"
          >
            <span class="mp__wrank" :class="{ 'mp__wrank--top': (g.position || g.rank) <= 3 }">{{ g.position || g.rank }}</span>
            <span class="mp__wcover">
              <img
                v-if="(trendImgStage[g.appId] || 0) < 3"
                :key="`ti-${g.appId}-${trendImgStage[g.appId] || 0}`"
                :src="trendImg(g.appId, trendImgStage[g.appId] || 0)"
                :alt="g.name"
                loading="lazy"
                :data-trend-img="g.appId"
                @error="trendImgFail(g.appId)"
              />
            </span>
            <span class="mp__wname">
              <strong>{{ g.name }}</strong>
              <span class="mp__wtags">
                <span v-if="ownedIds.has(g.appId)" class="mp__tag mp__tag--own">
                  <v-icon icon="mdi-check" size="13" /> {{ tt("Sende var") }}
                </span>
                <span v-if="g.siteCount" class="mp__tag mp__tag--site">
                  <v-icon icon="mdi-account-group-outline" size="13" />
                  <span>{{ g.siteCount }} {{ tt("kişi") }}<span class="mp__hide-sm">{{ tt(" oynadı") }}</span></span>
                  <v-tooltip activator="parent" location="top" max-width="280">
                    <strong>{{ tt("npmrungame'de oynayanlar") }}</strong><br />
                    {{ siteTip(g) }}
                  </v-tooltip>
                </span>
              </span>
            </span>
            <span class="mp__wstat" :title="tt(`Şu an {0} kişi oynuyor`, [nfc(g.current)])">
              <span class="mp__wstat-main">
                <span class="mp__wlive" aria-hidden="true" />
                <b>{{ nfk(g.current) }}</b>
              </span>
              <small>{{ tt("oynuyor") }}</small>
            </span>
            <span class="mp__wstat mp__hide-sm" :title="tt(`Son 24 saatte en fazla {0} kişi aynı anda oynadı`, [nfc(g.peakToday)])">
              <span class="mp__wstat-main">
                <v-icon icon="mdi-chart-line-variant" size="14" class="mp__wpeak-ico" />
                <b class="mp__wpeak">{{ nfk(g.peakToday) }}</b>
              </span>
              <small>{{ tt("24 sa zirve") }}</small>
            </span>
            <!-- Sırası değişmeyende işaret yok; boş hücre sütun hizasını korur -->
            <span v-if="g.delta === 0" class="mp__wsame" aria-hidden="true" />
            <span v-else class="mp__delta" :class="deltaClass(g)">
              {{ deltaLabel(g) }}
              <v-tooltip activator="parent" location="top">{{ deltaTitle(g) }}</v-tooltip>
            </span>
            <span v-if="signedIn" class="mp__wact">
              <button
                v-if="signedIn && !ownedIds.has(g.appId)"
                type="button"
                class="mp__radar-btn"
                :class="{ 'mp__radar-btn--done': radarIds.has(g.appId) }"
                :disabled="radarIds.has(g.appId) || radarBusy === g.appId"
                :title="radarIds.has(g.appId) ? tt('Radarında') : tt('Radarıma ekle')"
                @click="addToRadar(g)"
              >
                <v-icon
                  :icon="radarIds.has(g.appId) ? 'mdi-radar' : radarBusy === g.appId ? 'mdi-loading mdi-spin' : 'mdi-plus'"
                  size="16"
                />
                <span class="mp__hide-sm">{{ radarIds.has(g.appId) ? tt("Radarında") : "Radar" }}</span>
              </button>
            </span>
          </li>
        </ol>
        <p class="mp__world-note">
          {{ tt("Sıralama son 24 saatteki zirve oyuncu sayısına göre; ▲▼ geçen haftaya göre değişim.") }}
        </p>
      </section>


      <a
        v-if="liveTop"
        class="mp__live k-dark"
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
            <v-icon icon="mdi-earth" size="16" />
            {{
              liveTop.source === "steam"
                ? tt("Dünyada şu an en çok oynanan")
                : tt("Listemizde şu an en çok oynanan")
            }}
          </p>
          <h2 class="mp__live-title">{{ liveTop.name }}</h2>
          <div class="mp__live-meta">
            <span class="mp__live-chip">
              <span class="mp__live-chip-badge">
                <span class="mp__live-dot" aria-hidden="true" />
                {{ tt("Canlı") }}
              </span>
              {{ nf(liveShown) }} {{ tt("kişi oynuyor") }}
            </span>
            <span v-if="liveTop.peakToday" class="mp__live-peak">
              <v-icon icon="mdi-chart-line-variant" size="15" />
              {{ tt("Bugünün zirvesi") }} {{ nf(liveTop.peakToday) }}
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

      <header class="mp__site-head">
        <h2>
          <v-icon icon="mdi-account-group-outline" size="24" />
          {{ tt("npmrungame'de en çok oynananlar") }}
        </h2>
        <p>{{ tt("Üyelerimizin toplam oynama süresine göre sıralanır.") }}</p>
      </header>

      <div
        v-if="pending && !data"
        class="mp__skel"
        role="status"
        :aria-label="tt('Yükleniyor')"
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
        {{ tt("Henüz yeterli veri yok. Steam hesabını bağlayıp profilini herkese açık yaparsan bu listede yer alırsın.") }}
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
                <b>{{ nf(top.totalHours) }}</b> {{ tt("saat ·") }}
                {{ top.playerCount }} {{ tt("oyuncu") }}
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
                <span class="mp__player-hours">{{ nf(p.hours) }} {{ tt("sa") }}</span>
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
                :alt="tt(`{0} kapak görseli`, [g.name])"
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
                <b>{{ nf(g.totalHours) }}</b> {{ tt("saat ·") }}
                {{ g.playerCount }} {{ tt("oyuncu") }}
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
                    <span class="mp__player-hours">{{ nf(p.hours) }} {{ tt("sa") }}</span>
                  </NuxtLink>
                </li>
              </ul>
            </div>
          </li>
        </ol>

        <section v-if="!signedIn" class="mp__join">
          <div>
            <h2>{{ tt("Sen de listeye gir") }}</h2>
            <p>
              {{ tt("Steam hesabını bağla, profilini herkese açık yap; oynama sürelerin otomatik olarak buraya yansısın.") }}
            </p>
          </div>
          <NuxtLink to="/basla" class="mp__join-btn">
            <v-icon icon="mdi-rocket-launch" size="18" />
            {{ tt("Ücretsiz başla") }}
          </NuxtLink>
        </section>
      </template>


      <transition name="mp-toast">
        <div v-if="radarToast" class="mp__toast" role="status">
          <v-icon icon="mdi-radar" size="16" /> {{ radarToast }}
        </div>
      </transition>
    </main>
  </div>
</template>

<style scoped>
.mp {
  --mp-accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  --mp-muted: color-mix(in oklab, #a3b1c2 var(--tk), #0b1220);
  --mp-line: rgb(var(--ink) / 0.1);
  position: relative;
  min-height: 100vh;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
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
  background: color-mix(in srgb, rgba(5, 9, 16, 0.9) var(--dk), rgb(245 247 250 / 1));
}

.mp__nav {
  position: relative;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px));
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
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.mp__cta-sm {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  background: linear-gradient(135deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb)));
  color: color-mix(in srgb, #04130d var(--gk), #fff) !important;
}
@media (max-width: 640px) {
  .mp__hide-sm {
    display: none;
  }
}

.mp__main {
  position: relative;
  z-index: 1;
  max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px));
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
  background: color-mix(in srgb, #0b0d14 var(--dk), #fff);
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  text-decoration: none;
  box-shadow: 0 18px 44px rgb(0 0 0 / calc(0.35 * var(--sh)));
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
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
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
  border-right: 1px solid rgb(var(--ink) / 0.4);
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
  color: color-mix(in oklab, rgba(226, 232, 240, 0.8) var(--tn), rgb(11 18 32 / 1));
}
.mp__live-cover {
  flex-shrink: 0;
  width: min(30%, 17rem);
  aspect-ratio: 460 / 215;
  object-fit: cover;
  border-radius: 0.9rem;
  box-shadow: 0 12px 30px rgb(0 0 0 / calc(0.5 * var(--sh)));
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
.mp__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.mp__hero {
  position: relative;
  overflow: hidden;
  min-height: 15rem;
  padding: 2.2rem 1.75rem 2.1rem;
  border-radius: 1.6rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25));
  background: color-mix(in srgb, #060b12 var(--dk), #fff);
  box-shadow: 0 20px 50px rgb(0 0 0 / calc(0.4 * var(--sh)));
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
  background: linear-gradient(180deg, color-mix(in oklab, #fff var(--tn), #0f172a) 20%, color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)) 100%);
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
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.32) var(--gk), rgb(37 99 235 / 0.32));
  background: color-mix(in srgb, rgba(5, 12, 12, 0.6) var(--dk), rgb(255 255 255 / 0.6));
  backdrop-filter: blur(8px);
  font-size: 0.8rem;
  font-weight: 700;
  color: color-mix(in oklab, #d1fae5 var(--gk), var(--gt));
}
.mp__stat b {
  font-weight: 900;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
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
    rgb(var(--ink) / 0.05) 30%,
    color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14)) 50%,
    rgb(var(--ink) / 0.05) 70%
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
  background: color-mix(in srgb, #0b1018 var(--dk), #fff);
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
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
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
  background: color-mix(in srgb, rgba(5, 12, 12, 0.82) var(--dk), rgb(255 255 255 / 0.82));
  border: 1px solid var(--mp-line);
  font-weight: 900;
  font-size: 1rem;
}
.mp__rank--gold {
  min-width: 3.2rem;
  height: 3.2rem;
  font-size: 1.7rem;
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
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
  background: rgb(var(--ink) / 0.06);
}
.mp__av {
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.16);
}
.mp__av--fb {
  display: inline-grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.2) var(--gk), rgb(37 99 235 / 0.2));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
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
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}
.mp__bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, #10b981 var(--gk), var(--gb)), color-mix(in srgb, #34d399 var(--gk), var(--gb)));
}
.mp__player-hours {
  min-width: 4rem;
  text-align: right;
  font-size: 0.85rem;
  font-weight: 850;
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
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
  background: color-mix(in srgb, rgba(12, 18, 32, 0.82) var(--dk), rgb(255 255 255 / 0.82));
  backdrop-filter: blur(8px);
}
.mp__card-cover {
  position: relative;
  aspect-ratio: 460 / 215;
  background: color-mix(in srgb, #0a0f18 var(--dk), #fff);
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
  color: color-mix(in oklab, rgba(52, 211, 153, 0.5) var(--gk), color-mix(in srgb, var(--gt) 70%, transparent));
  background:
    radial-gradient(circle at 30% 20%, color-mix(in srgb, rgba(16, 185, 129, 0.25) var(--gk), rgb(37 99 235 / 0.25)), transparent 60%),
    linear-gradient(135deg, color-mix(in srgb, #0f1a2b var(--dk), #fff), color-mix(in srgb, #0a0f18 var(--dk), #fff));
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
.mp__world {
  margin: 0 0 2.5rem;
}
.mp__world-hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 20px;
  border: 1px solid var(--mp-line);
  padding: clamp(1.4rem, 3vw, 2.2rem);
  margin-bottom: 0.4rem;
  background: linear-gradient(135deg, color-mix(in srgb, #0d1626 var(--dk), #fff), color-mix(in srgb, #080d17 var(--dk), #fff));
}
.mp__world-art {
  position: absolute;
  inset: 0;
  z-index: -1;
  display: flex;
}
.mp__world-shot {
  flex: 1 1 0;
  min-width: 0;
  background-size: cover;
  background-position: center;
  transform: skewX(-12deg) scale(1.08);
  opacity: 1;
  animation: mp-pan 24s ease-in-out infinite alternate;
}
.mp__world-shot:nth-child(2) { animation-delay: -6s; }
.mp__world-shot:nth-child(3) { animation-delay: -12s; }
.mp__world-shot:nth-child(4) { animation-delay: -18s; }
.mp__world-art::after {
  content: "";
  position: absolute;
  inset: 0;
  background:
    linear-gradient(90deg, rgba(5, 10, 20, 0.92) 0%, rgba(5, 10, 20, 0.62) 42%, rgba(5, 10, 20, 0.08) 100%),
    linear-gradient(0deg, rgba(5, 10, 20, 0.55) 0%, transparent 45%);
}
.mp__world-copy {
  position: relative;
  max-width: 640px;
}
.mp__world-hero h2 {
  font-size: clamp(1.7rem, 3.4vw, 2.5rem);
  font-weight: 800;
  margin: 0.2rem 0 0.5rem;
}
.mp__world-hero .mp__world-lead {
  margin-bottom: 1rem;
}
.mp__world-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.mp__world-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.8rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.07);
  border: 1px solid rgb(var(--ink) / 0.12);
  backdrop-filter: blur(8px);
  color: color-mix(in oklab, rgba(232, 238, 247, 0.8) var(--tn), rgb(11 18 32 / 1));
}
.mp__world-pill b {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.mp__world-pill em {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-style: normal;
  font-weight: 700;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
@media (max-width: 480px) {
  .mp__world-pill {
    max-width: 100%;
    font-size: 0.72rem;
    gap: 0.3rem;
    padding: 0.35rem 0.6rem;
    white-space: nowrap;
  }
  .mp__world-pill b {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
.mp__world-pill-up {
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252) !important;
}
.mp__world-pill-ico--gold {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.mp__sk--pill {
  width: 14rem;
  height: 2rem;
  border-radius: 999px;
}
@media (prefers-reduced-motion: reduce) {
  .mp__world-shot { animation: none; }
}
.mp__world-head h2 {
  font-size: clamp(1.6rem, 3vw, 2.2rem);
  font-weight: 800;
  margin: 0.2rem 0 0.4rem;
}
.mp__world-lead {
  color: var(--mp-muted);
  max-width: 640px;
  margin: 0 0 1.4rem;
}
.mp__site-head {
  margin: 2.4rem 0 0;
}
.mp__site-head h2 {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0;
  font-size: clamp(1.25rem, 3vw, 1.6rem);
  font-weight: 850;
  letter-spacing: -0.02em;
  line-height: 1.2;
}
.mp__site-head h2 :deep(.v-icon) {
  color: var(--mp-accent);
}
.mp__site-head p {
  margin: 0.35rem 0 0;
  font-size: 0.88rem;
  color: var(--mp-muted);
}
.mp__world-h3 {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 1.05rem;
  font-weight: 700;
  margin: 1.4rem 0 0.8rem;
}
.mp__fire {
  color: color-mix(in oklab, #fb923c var(--ck), #924b00);
}
.mp__risers-rail {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 0.8rem;
}
.mp__riser {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  min-height: 168px;
  border-radius: 14px;
  border: 1px solid var(--mp-line);
  background: color-mix(in srgb, #111827 var(--dk), #fff);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 0.75rem 0.85rem;
  transition: transform 0.2s ease, border-color 0.2s ease;
}
.mp__riser:hover {
  transform: translateY(-2px);
  border-color: rgba(251, 146, 60, 0.5);
}
.mp__riser-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -2;
}
.mp__riser-veil {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(180deg, rgba(5, 9, 16, 0.1) 0%, rgba(5, 9, 16, 0.92) 100%);
}
.mp__riser-name {
  display: block;
  font-size: 1.1rem;
  font-weight: 800;
  line-height: 1.25;
  margin-bottom: 0.4rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-shadow: 0 2px 8px rgb(0 0 0 / calc(0.6 * var(--sh)));
}
.mp__riser-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}
.mp__riser-rank {
  font-size: 0.78rem;
  font-weight: 600;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.85) var(--tn), rgb(11 18 32 / 1));
  white-space: nowrap;
}
.mp__riser-body {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
}
.mp__riser-body strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mp__riser-live {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.64rem;
  font-weight: 700;
  padding: 0.14rem 0.45rem;
  border-radius: 999px;
  color: #fff;
  background: rgba(220, 38, 38, 0.82);
  box-shadow: 0 2px 8px rgba(220, 38, 38, 0.3);
  white-space: nowrap;
}
.mp__riser-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #fff;
  animation: mp-live-pulse 1.4s ease-out infinite;
}
@keyframes mp-live-pulse {
  0% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.85); opacity: 1; }
  70% { box-shadow: 0 0 0 7px rgba(255, 255, 255, 0); opacity: 0.7; }
  100% { box-shadow: 0 0 0 0 rgba(255, 255, 255, 0); opacity: 1; }
}
.mp__riser--sk {
  justify-content: space-between;
  background: linear-gradient(135deg, color-mix(in srgb, #131c2b var(--dk), #fff), color-mix(in srgb, #0c121d var(--dk), #fff));
}
.mp__sk--chip {
  width: 7.5rem;
  height: 1.3rem;
  border-radius: 999px;
}
.mp__sk--rank-sm {
  width: 1.2rem;
  height: 1rem;
}
.mp__sk--cover-sm {
  width: 92px;
  height: 43px;
  border-radius: 6px;
}
.mp__wlist--sk {
  margin-top: 1.4rem;
}
.mp__wlist--sk .mp__wrow {
  grid-template-columns: 2.2rem 92px minmax(0, 1fr);
}
@media (prefers-reduced-motion: reduce) {
  .mp__riser-dot { animation: none; }
}
.mp__riser-body strong {
  font-size: 0.98rem;
}
.mp__riser-body span {
  font-size: 0.78rem;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.8) var(--tn), rgb(11 18 32 / 1));
}
.mp__delta--big {
  position: absolute;
  top: 0.6rem;
  left: 0.6rem;
}

.mp__delta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 4.4rem;
  cursor: default;
  font-size: 0.75rem;
  font-weight: 800;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  white-space: nowrap;
}
.mp__delta--up {
  background: rgba(52, 211, 153, 0.18);
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252);
}
.mp__delta--down {
  background: rgba(248, 113, 113, 0.15);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}
.mp__delta--same {
  background: rgb(var(--ink) / 0.06);
  color: var(--mp-muted);
}
.mp__delta--new {
  background: rgba(251, 146, 60, 0.2);
  color: color-mix(in oklab, #fdba74 var(--ck), #895200);
}
.mp__delta--big.mp__delta--up {
  background: rgba(6, 78, 59, 0.85);
}

.mp__wlist {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--mp-line);
  border-radius: 14px;
  overflow: hidden;
  background: color-mix(in srgb, rgba(13, 20, 33, 0.7) var(--dk), rgb(255 255 255 / 0.7));
}
.mp__wrow {
  display: grid;
  grid-template-columns: 2.2rem 92px minmax(0, 1fr) 5.5rem 5.5rem 4.4rem 6.2rem;
  align-items: center;
  gap: 0.8rem;
  padding: 0.55rem 0.9rem;
  border-top: 1px solid var(--mp-line);
}
.mp__wlist--guest .mp__wrow {
  grid-template-columns: 2.2rem 92px minmax(0, 1fr) 5.5rem 5.5rem 4.4rem;
}
.mp__wrow:first-child {
  border-top: 0;
}
.mp__wrow:hover {
  background: rgb(var(--ink) / 0.03);
}
.mp__wrank {
  font-weight: 800;
  color: var(--mp-muted);
  text-align: center;
}
.mp__wrank--top {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.mp__wcover {
  width: 92px;
  height: 43px;
  border-radius: 6px;
  overflow: hidden;
  background: rgb(var(--ink) / 0.05);
}
.mp__wcover img,
.mp__riser-bg {
  /* yedek görsel gelene kadar kırık görsel yazısı görünmesin */
  color: transparent;
}
.mp__wcover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.mp__wname {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.mp__wname strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mp__wtags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.mp__tag {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-size: 0.7rem;
  font-weight: 600;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
}
.mp__tag--own {
  background: color-mix(in srgb, rgba(52, 211, 153, 0.15) var(--gk), rgb(37 99 235 / 0.15));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}
.mp__tag--site {
  background: rgba(96, 165, 250, 0.14);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}
.mp__wstat {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.15;
}
.mp__wstat-main {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.mp__wstat b {
  font-size: 1rem;
  font-variant-numeric: tabular-nums;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
.mp__wstat small {
  font-size: 0.68rem;
  color: var(--mp-muted);
}
.mp__wlive {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.2);
}
b.mp__wpeak {
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
.mp__wpeak-ico {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.mp__wnum {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.15;
}
.mp__wnum b {
  font-variant-numeric: tabular-nums;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
.mp__wnum small {
  font-size: 0.68rem;
  color: var(--mp-muted);
}
.mp__wact {
  display: flex;
  justify-content: flex-end;
}
.mp__radar-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.3rem 0.6rem;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  background: transparent;
  cursor: pointer;
  transition: background 0.15s ease;
}
.mp__radar-btn:hover:not(:disabled) {
  background: color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}
.mp__radar-btn--done {
  border-color: var(--mp-line);
  color: var(--mp-muted);
  cursor: default;
}
.mp__world-note {
  font-size: 0.75rem;
  color: var(--mp-muted);
  margin-top: 0.6rem;
}
.mp__toast {
  position: fixed;
  left: 50%;
  bottom: 1.5rem;
  transform: translateX(-50%);
  z-index: 20;
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.6rem 1rem;
  border-radius: 999px;
  background: color-mix(in srgb, #064e3b var(--gk), var(--gb));
  color: #d1fae5;
  font-size: 0.85rem;
  font-weight: 600;
  box-shadow: 0 10px 30px rgb(0 0 0 / calc(0.4 * var(--sh)));
}
.mp-toast-enter-active,
.mp-toast-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.mp-toast-enter-from,
.mp-toast-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
@media (max-width: 720px) {
  .mp__wrow {
    grid-template-columns: 1.5rem 72px minmax(0, 1fr) auto 2.2rem;
    grid-template-rows: auto auto;
    column-gap: 0.6rem;
    row-gap: 0.25rem;
    padding: 0.65rem 0.7rem;
  }
  .mp__wlist--guest .mp__wrow {
    grid-template-columns: 1.5rem 72px minmax(0, 1fr) auto;
  }
  /* Sağda üstte oyuncu sayısı, altında sıra değişimi; diğerleri iki satırı kaplar */
  .mp__wrow > .mp__wrank { grid-area: 1 / 1 / 3 / 2; }
  .mp__wrow > .mp__wcover { grid-area: 1 / 2 / 3 / 3; }
  .mp__wrow > .mp__wname { grid-area: 1 / 3 / 3 / 4; }
  .mp__wrow > .mp__wstat { grid-area: 1 / 4 / 2 / 5; justify-self: end; }
  .mp__wrow > .mp__delta {
    grid-area: 2 / 4 / 3 / 5;
    justify-self: end;
    min-width: 0;
    padding: 0.1rem 0.45rem;
    font-size: 0.68rem;
  }
  .mp__wrow > .mp__wact { grid-area: 1 / 5 / 3 / 6; }
  .mp__wrow--same > .mp__wstat { grid-row: 1 / 3; }
  .mp__wrow > .mp__wsame { display: none; }
  .mp__wname strong {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    font-size: 0.86rem;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .mp__wrow .mp__tag {
    white-space: nowrap;
  }
  .mp__wrow .mp__wstat b {
    font-size: 0.92rem;
  }
  .mp__wrow .mp__radar-btn {
    padding: 0.4rem;
  }
  .mp__wcover {
    width: 72px;
    height: 34px;
  }
  .mp__wrow .mp__hide-sm {
    display: none;
  }
}

.mp__join {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-top: 1.5rem;
  padding: 1.3rem 1.4rem;
  border-radius: 1.2rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.3) var(--gk), rgb(37 99 235 / 0.3));
  background: linear-gradient(135deg, color-mix(in srgb, rgba(16, 185, 129, 0.16) var(--gk), rgb(37 99 235 / 0.12)), color-mix(in srgb, rgba(8, 12, 18, 0.7) var(--dk), #fff));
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
  background: linear-gradient(135deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #10b981 var(--gk), var(--gb)));
  color: color-mix(in srgb, #04130d var(--gk), #fff);
  font-weight: 850;
  text-decoration: none;
}

@media (prefers-reduced-motion: reduce) {
  .mp__hero-shot {
    animation: none;
  }
}
</style>
