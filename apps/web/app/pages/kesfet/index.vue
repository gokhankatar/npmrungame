<script setup lang="ts">
import SubtitleNavLink from "~/components/layout/SubtitleNavLink.vue";
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import { useDiscoverSocial } from "~/composables/social/useDiscoverSocial";
import { useDiscoverModeration } from "~/composables/social/useDiscoverModeration";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { isAppManager } from "~/utils/admin/userRoles";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import DiscoverFeedRow from "~/components/discover/DiscoverFeedRow.vue";
import DiscoverKesfetSkeleton from "~/components/discover/DiscoverKesfetSkeleton.vue";
import DiscoverRankFireBg from "~/components/discover/DiscoverRankFireBg.vue";
import DiscoverRichMoneyBg from "~/components/discover/DiscoverRichMoneyBg.vue";
import DiscoverActivities from "~/components/discover/DiscoverActivities.vue";
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import {
  DISCOVER_FEED_PREVIEW,
  discoverFeedHasMore,
  pickDiscoverFeedPreview,
} from "~/utils/social/discoverFeed";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";
import { playerCardTitleKey } from "~/utils/ranking/playerCardTitle";

definePageMeta({
  layout: false,
});

useSeoMeta({
  title: tt("Keşfet · npmrungame"),
  description:
    tt("npmrungame’deki oyuncuları keşfet — kim ne oynuyor, kim ne bitirdi, arkadaş ekle."),
  robots: "index, follow",
});

const {
  loading,
  errorMsg,
  meUid,
  meCard,
  players,
  feed,
  liveNow,
  friendRequestsIn,
  achievements,
  canModerate,
  loadDiscover,
  sendFriendRequest,
  acceptFriend,
  removeFriend,
} = useDiscoverSocial();

/** Keşfet kapak: kırık URL → sonraki aday */
const coverFailIndex = ref<Record<string, number>>({});

function coverCandidatesOf(item: {
  cover?: string | null;
  coverCandidates?: string[];
}) {
  if (item.coverCandidates?.length) return item.coverCandidates;
  const c = String(item.cover || "").trim();
  return c ? [c] : [];
}

function coverSrc(key: string, item: { cover?: string | null; coverCandidates?: string[] }) {
  const candidates = coverCandidatesOf(item);
  if (!candidates.length) return "";
  const idx = coverFailIndex.value[key] || 0;
  return candidates[Math.min(idx, candidates.length - 1)] || "";
}

function onCoverError(
  key: string,
  item: { cover?: string | null; coverCandidates?: string[] }
) {
  const candidates = coverCandidatesOf(item);
  const cur = coverFailIndex.value[key] || 0;
  if (cur < candidates.length - 1) {
    coverFailIndex.value = { ...coverFailIndex.value, [key]: cur + 1 };
  } else {
    coverFailIndex.value = { ...coverFailIndex.value, [key]: candidates.length };
  }
}

function coverExhausted(
  key: string,
  item: { cover?: string | null; coverCandidates?: string[] }
) {
  const candidates = coverCandidatesOf(item);
  if (!candidates.length) return true;
  return (coverFailIndex.value[key] || 0) >= candidates.length;
}

function thumbKey(uid: string, gameId: string) {
  return `thumb:${uid}:${gameId}`;
}

function playerBannerGame(p: {
  currentGames: Array<{ cover?: string | null; coverCandidates?: string[] }>;
  completedGames: Array<{ cover?: string | null; coverCandidates?: string[] }>;
}) {
  return p.currentGames[0] || p.completedGames[0] || null;
}

const {
  busy: modBusy,
  hidePlayer,
  unhidePlayer,
  reportPlayer,
  clearReportsFor,
  setFeatured,
  setWeekScore,
} = useDiscoverModeration();

const _store = store();
const { tx } = useAppLocale();

/** Kart puanına göre unvan (Efsane Gamer, Harbi Oyuncu…) — harf notu yerine */
function cardTitle(score: number | null | undefined) {
  return tx(playerCardTitleKey(Number(score) || 0));
}
const { displayName } = useUserProfile();
const isOwner = computed(() => isChannelOwner(_store.user?.uid));

const isManager = computed(() =>
  isAppManager(_store.user?.uid, _store.user?.role)
);

const busyUid = ref<string | null>(null);
const toast = ref("");
const navOpen = ref(false);
const route = useRoute();
const { refresh: refreshInbox } = useFriendInbox();

function closeNav() {
  navOpen.value = false;
}

watch(navOpen, (open) => {
  if (!import.meta.client) return;
  document.documentElement.style.overflow = open ? "hidden" : "";
});

watch(
  () => route.path,
  () => closeNav()
);

onUnmounted(() => {
  if (import.meta.client) document.documentElement.style.overflow = "";
});

const liveCount = computed(() => liveNow.value.length);

/* ── Şu an canlıda: aynı oyunu oynayan 2+ kişi tek kartta ── */
type LivePerson = (typeof liveNow.value)[number];
type LiveGroup = {
  key: string;
  name: string;
  platform: LivePerson["playingPlatform"];
  appId: string | null;
  icon: string | null;
  players: LivePerson[];
};
function liveGameKey(p: LivePerson) {
  // Ada göre: Steam'den, PlayStation'dan ya da Xbox'tan oynayan aynı kartta
  return String(p.playingNow || "").replace(/[™®©]/g, "").trim().toLowerCase() || `uid:${p.uid}`;
}
const liveSplit = computed(() => {
  const map = new Map<string, LiveGroup>();
  for (const p of liveNow.value) {
    const key = liveGameKey(p);
    let g = map.get(key);
    if (!g) {
      g = {
        key,
        name: p.playingNow || "",
        platform: p.playingPlatform,
        appId: p.playingPlatform === "steam" ? p.playingAppId : null,
        icon: p.playingIcon || null,
        players: [],
      };
      map.set(key, g);
    }
    else if (!g.appId && p.playingPlatform === "steam") {
      g.platform = "steam";
      g.appId = p.playingAppId;
      g.icon = p.playingIcon || g.icon;
    }
    g.players.push(p);
  }
  const groups: LiveGroup[] = [];
  const singles: LivePerson[] = [];
  for (const g of map.values()) {
    if (g.players.length > 1) groups.push(g);
    else singles.push(g.players[0]!);
  }
  groups.sort((a, b) => b.players.length - a.players.length);
  return { groups, singles };
});
function livePlayerNames(g: LiveGroup) {
  const names = g.players.map((p) => p.displayName);
  if (names.length <= 3) return names.slice(0, -1).join(", ") + tt(" ve ") + names.at(-1);
  return tt(`{0} ve {1} kişi daha`, [names.slice(0, 2).join(", "), names.length - 2]);
}

/**
 * Steam'de o oyunu şu an oynayan toplam kişi.
 * Steam oyunu: appId ile · PSN/Xbox: Steam'de birebir aynı adlı oyun varsa onun sayısı
 */
const steamLiveCounts = ref<Record<string, number | null>>({});
const nameLiveCounts = ref<Record<string, number | null>>({});
watch(
  () => {
    const ids = new Set<string>();
    const names = new Set<string>();
    for (const p of liveNow.value) {
      if (p.playingPlatform === "steam" && p.playingAppId) ids.add(p.playingAppId);
      else if (p.playingNow) names.add(p.playingNow.trim());
    }
    return [[...ids].sort().join(","), [...names].sort().slice(0, 10).join("|")] as const;
  },
  async ([ids, names]) => {
    if ((!ids && !names) || !import.meta.client) return;
    const res = await $fetch<{
      players: Record<string, number | null>;
      byName?: Record<string, { n: number | null }>;
    }>("/api/steam/current-players", {
      query: { ...(ids ? { appIds: ids } : {}), ...(names ? { names } : {}) },
    }).catch(() => null);
    if (res?.players) steamLiveCounts.value = { ...steamLiveCounts.value, ...res.players };
    if (res?.byName) {
      const next = { ...nameLiveCounts.value };
      for (const [k, v] of Object.entries(res.byName)) next[k] = v?.n ?? null;
      nameLiveCounts.value = next;
    }
  },
  { immediate: true },
);
/** Kişinin oynadığı oyunun Steam'deki anlık oyuncu sayısı (bilinmiyorsa null) */
function liveCountOf(p: { playingPlatform: string | null; playingAppId: string | null; playingNow: string | null }) {
  if (p.playingPlatform === "steam" && p.playingAppId) {
    return steamLiveCounts.value[p.playingAppId] ?? null;
  }
  const name = String(p.playingNow || "").trim();
  return name ? (nameLiveCounts.value[name] ?? null) : null;
}
function groupLiveCount(g: LiveGroup) {
  return liveCountOf({ playingPlatform: g.platform, playingAppId: g.appId, playingNow: g.name });
}
function fmtCount(n: number) {
  return n.toLocaleString(dateLocale());
}


const featuredPlayer = computed(() =>
  players.value.find((p) => p.isFeatured) || null
);
const weekScorePlayer = computed(() =>
  players.value.find((p) => p.isWeekScore) || null
);

/** "En İyi Oyuncular" — sıralama puanı olan ilk 10 (sen de dahilsin) */
const BOARD_LIMIT = 10;
const scoreboardTop = computed(() => {
  type Row = {
    uid: string;
    displayName: string;
    photoURL: string | null;
    rankPoints: number;
    rankEstimated: boolean;
    rankPlatinum: number | null;
    rankAchievements: number | null;
    rankPlatforms: number | null;
    badgeTop: { id: string; t: number }[];
    badgeLevel: number | null;
    /** Vitrine sığmayan rozet sayısı (+N) */
    badgeMore: number;
    isSelf?: boolean;
  };
  const rows: Row[] = players.value
    .filter((p) => p.rankPoints != null && !p.modHidden)
    .map((p) => ({
      uid: p.uid,
      displayName: p.displayName,
      photoURL: p.photoURL,
      rankPoints: p.rankPoints as number,
      rankEstimated: p.rankEstimated,
      rankPlatinum: p.rankPlatinum,
      rankAchievements: p.rankAchievements,
      rankPlatforms: p.rankPlatforms,
      badgeTop: p.badgeTop || [],
      badgeLevel: p.badgeLevel ?? null,
      badgeMore: Math.max(0, (p.badgeCount || 0) - (p.badgeTop?.length || 0)),
    }));
  const me = meCard.value;
  if (me?.rankPoints != null && !rows.some((r) => r.uid === me.uid)) {
    rows.push({
      uid: me.uid,
      displayName: me.displayName,
      photoURL: me.photoURL,
      rankPoints: me.rankPoints,
      rankEstimated: me.rankEstimated,
      rankPlatinum: me.rankPlatinum,
      rankAchievements: me.rankAchievements,
      rankPlatforms: me.rankPlatforms,
      badgeTop: me.badgeTop || [],
      badgeLevel: me.badgeLevel ?? null,
      badgeMore: Math.max(0, (me.badgeCount || 0) - (me.badgeTop?.length || 0)),
      isSelf: true,
    });
  }
  return rows.sort((a, b) => b.rankPoints - a.rankPoints).slice(0, BOARD_LIMIT);
});

function formatPoints(n: number) {
  return n.toLocaleString(dateLocale());
}

const LIVE_SRC = {
  steam: { icon: "mdi-steam", label: tt("Steam canlı") },
  psn: { icon: "mdi-sony-playstation", label: tt("PlayStation canlı") },
  xbox: { icon: "mdi-microsoft-xbox", label: tt("Xbox canlı") },
} as const;
const consoleImgBroken = reactive<Record<string, boolean>>({});

/** "Şu an canlıda" oyun görseli: klasik kapsül yoksa (yeni oyunlar) Steam store'daki hash'li görsel */
const liveStoreImg = ref<Record<string, string>>({});
const liveBroken = ref<Record<string, boolean>>({});
function liveImgSrc(appId: string) {
  return (
    liveStoreImg.value[appId] ||
    `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`
  );
}
/** 0: klasik adres denendi → 1: yeni CDN yolu denendi → 2: mağaza API'si denendi */
const liveStage: Record<string, number> = {};
async function onLiveImgError(appId: string) {
  const stage = liveStage[appId] ?? 0;
  liveStage[appId] = stage + 1;
  if (stage === 0) {
    // Steam'in yeni CDN yolu (klasik yol yoksa çoğu oyunda burada var)
    liveStoreImg.value = {
      ...liveStoreImg.value,
      [appId]: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
    };
    return;
  }
  if (stage === 1) {
    // Mağaza API'sindeki hash'li adres
    try {
      const r = await $fetch<{ data?: Record<string, string> }>(
        "/api/steam/store-images",
        { query: { appIds: appId } }
      );
      const u = r?.data?.[appId];
      if (u) {
        liveStoreImg.value = { ...liveStoreImg.value, [appId]: u };
        return;
      }
    } catch {
      /* görsel yoksa gizle */
    }
  }
  liveBroken.value = { ...liveBroken.value, [appId]: true };
}

/** Hero banner arka planı: Steam kütüphane görselleri (Witcher 3, God of War, TLOU, Elden Ring, Cyberpunk) */
const HERO_GAMES = [
  { id: 292030, name: "The Witcher 3" },
  { id: 1593500, name: "God of War" },
  { id: 1888930, name: "The Last of Us Part I" },
  { id: 1245620, name: "Elden Ring" },
  { id: 1091500, name: "Cyberpunk 2077" },
];
const heroImg = (id: number) =>
  `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/library_hero.jpg`;

/** "En Zengin Kütüphane" — tahmini kütüphane değeri en yüksek ilk 10 */
const RICH_ICONS = {
  steam: "mdi-steam",
  psn: "mdi-sony-playstation",
  xbox: "mdi-microsoft-xbox",
  epic: EPIC_GAMES_ICON,
} as const;
const richBoard = computed(() => {
  type Row = {
    uid: string;
    displayName: string;
    photoURL: string | null;
    cents: number;
    icons: string[];
    isSelf?: boolean;
  };
  // Değeri hesaplanan platformlar + bağlı Steam/PSN (değer henüz çıkmamış olsa da ikonu görünür)
  const iconsOf = (p: {
    libraryValueParts?: Record<string, number | undefined>;
    steamId?: string | null;
    psnOnlineId?: string | null;
  }) =>
    (Object.keys(RICH_ICONS) as (keyof typeof RICH_ICONS)[])
      .filter(
        (k) =>
          (p.libraryValueParts?.[k] || 0) > 0 ||
          (k === "steam" && !!p.steamId) ||
          (k === "psn" && !!p.psnOnlineId),
      )
      .map((k) => RICH_ICONS[k]);
  const rows: Row[] = players.value
    .filter((p) => (p.libraryValueCents ?? 0) > 0 && !p.modHidden)
    .map((p) => ({
      uid: p.uid,
      displayName: p.displayName,
      photoURL: p.photoURL,
      cents: p.libraryValueCents as number,
      icons: iconsOf(p),
    }));
  const me = meCard.value;
  if ((me?.libraryValueCents ?? 0) > 0 && !rows.some((r) => r.uid === me!.uid)) {
    rows.push({
      uid: me!.uid,
      displayName: me!.displayName,
      photoURL: me!.photoURL,
      cents: me!.libraryValueCents as number,
      icons: iconsOf(me!),
      isSelf: true,
    });
  }
  return rows.sort((a, b) => b.cents - a.cents).slice(0, BOARD_LIMIT);
});
/** İlk 5: genişlik, 1. sıraya göre değer oranı (ör. 109k / 126k ≈ %87) */
const RICH_BAR_COUNT = 5;
function richBarPct(place: number, cents: number) {
  if (place >= RICH_BAR_COUNT) return 100;
  const top = richBoard.value[0]?.cents || 0;
  if (!top) return 100;
  return Math.max(38, Math.min(100, Math.round((cents / top) * 1000) / 10));
}
function formatLibValue(cents: number) {
  return `₺${Math.round(cents / 100).toLocaleString(dateLocale())}`;
}

const feedPreview = computed(() =>
  pickDiscoverFeedPreview(feed.value, DISCOVER_FEED_PREVIEW)
);
const feedHasMore = computed(() =>
  discoverFeedHasMore(feed.value, DISCOVER_FEED_PREVIEW)
);

function showToast(msg: string) {
  toast.value = msg;
  window.setTimeout(() => {
    if (toast.value === msg) toast.value = "";
  }, 2400);
}

async function onFriendAction(
  uid: string,
  action: "add" | "accept" | "cancel"
) {
  if (!meUid.value) {
    await navigateTo("/basla");
    return;
  }
  busyUid.value = uid;
  try {
    if (action === "add") {
      await sendFriendRequest(uid);
      await refreshInbox();
      showToast(tt("Arkadaşlık isteği gönderildi"));
    } else if (action === "accept") {
      await acceptFriend(uid);
      await refreshInbox();
      showToast(tt("Artık arkadaşsınız"));
    } else {
      await removeFriend(uid);
      await refreshInbox();
      showToast(tt("İstek kaldırıldı"));
    }
  } catch {
    showToast(tt("İşlem başarısız — giriş yapıp tekrar dene"));
  } finally {
    busyUid.value = null;
  }
}

async function onModAction(
  uid: string,
  action: "hide" | "unhide" | "report" | "clearReport" | "feature" | "unfeature" | "week" | "unweek"
) {
  if (!canModerate.value || !meUid.value) return;
  try {
    if (action === "hide") {
      await hidePlayer(uid);
      showToast("Oyuncu gizlendi (bayrak)");
    } else if (action === "unhide") {
      await unhidePlayer(uid);
      showToast(tt("Gizlilik kaldırıldı"));
    } else if (action === "report") {
      await reportPlayer(uid, meUid.value, displayName.value, "");
      showToast(tt("Bildirim işaretlendi"));
    } else if (action === "clearReport") {
      await clearReportsFor(uid);
      showToast("Bildirim temizlendi");
    } else if (action === "feature") {
      await setFeatured(uid);
      showToast(tt("Öne çıkan oyuncu seçildi"));
    } else if (action === "unfeature") {
      await setFeatured(null);
      showToast(tt("Öne çıkan kaldırıldı"));
    } else if (action === "week") {
      await setWeekScore(uid);
      showToast(tt("Haftanın skoru seçildi"));
    } else if (action === "unweek") {
      await setWeekScore(null);
      showToast(tt("Haftanın skoru kaldırıldı"));
    }
    await loadDiscover();
  } catch {
    showToast(tt("Moderasyon kaydı yazılamadı"));
  }
}

</script>

<template>
  <div class="disc">
    <div class="disc__bg" aria-hidden="true">
      <CommonDailyBackdrop class="disc__bg-img" />
      <div class="disc__veil" />
      <div class="disc__glow disc__glow--a" />
      <div class="disc__glow disc__glow--b" />
    </div>

    <header class="disc__nav">
      <NuxtLink to="/" class="disc__brand" :aria-label="tt('npmrungame anasayfa')">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          class="disc__logo"
          width="40"
          height="40"
        />
        <span class="disc__brand-text">
          <strong>npmrungame</strong>
          <small>{{ tt("sosyal keşif") }}</small>
        </span>
      </NuxtLink>
      <div class="disc__nav-end">
        <button
          type="button"
          class="disc__menu-btn"
          :aria-expanded="navOpen"
          aria-controls="disc-nav-panel"
          :aria-label="navOpen ? tt('Menüyü kapat') : tt('Menüyü aç')"
          @click="navOpen = !navOpen"
        >
          <v-icon :icon="navOpen ? 'mdi-close' : 'mdi-menu'" size="22" />
        </button>
        <nav class="disc__nav-links disc__nav-links--desktop" :aria-label="tt('Keşfet menü')">
          <SubtitleNavLink chip />
          <NuxtLink to="/">{{ tt("Anasayfa") }}</NuxtLink>
          <NuxtLink to="/en-cok-oynananlar">{{ tt("En çok oynananlar") }}</NuxtLink>
          <NuxtLink v-if="meUid" to="/dashboard" class="disc__nav-panel"
            >{{ tt("Panele dön") }}</NuxtLink
          >
          <NuxtLink v-else to="/basla" class="disc__cta-sm">{{ tt("Başla") }}</NuxtLink>
        </nav>
      </div>
    </header>

    <div
      v-if="navOpen"
      id="disc-nav-panel"
      class="disc__nav-sheet"
      role="dialog"
      aria-modal="true"
      :aria-label="tt('Menü')"
    >
      <div class="disc__nav-sheet__head">
        <NuxtLink to="/" class="disc__brand" @click="closeNav">
          <img
            src="/media/brand/oyuntakip-logo.png"
            alt=""
            class="disc__logo"
            width="40"
            height="40"
          />
          <span class="disc__brand-text">
            <strong>npmrungame</strong>
            <small>{{ tt("sosyal keşif") }}</small>
          </span>
        </NuxtLink>
        <button
          type="button"
          class="disc__menu-btn"
          :aria-label="tt('Menüyü kapat')"
          @click="closeNav"
        >
          <v-icon icon="mdi-close" size="22" />
        </button>
      </div>
      <nav class="disc__nav-sheet__links" :aria-label="tt('Mobil menü')">
        <NuxtLink to="/" @click="closeNav">{{ tt("Anasayfa") }}</NuxtLink>
        <SubtitleNavLink @click="closeNav" />
        <NuxtLink to="/en-cok-oynananlar" @click="closeNav">{{ tt("En çok oynananlar") }}</NuxtLink>
        <NuxtLink
          v-if="meUid"
          to="/dashboard"
          class="disc__cta-sm"
          @click="closeNav"
        >
          <v-icon icon="mdi-view-dashboard-outline" size="16" />
          {{ tt("Panele dön") }}
        </NuxtLink>
        <NuxtLink v-else to="/basla" class="disc__cta-sm" @click="closeNav">
          <v-icon icon="mdi-rocket-launch" size="16" />
          {{ tt("Başla") }}
        </NuxtLink>
      </nav>
      <div class="disc__nav-sheet__prefs">
        <CommonAppPreferences variant="inline" />
      </div>
    </div>

    <main class="disc__main">
      <DiscoverWeeklyRiser :page-title="tt('Keşfet')">
      <header class="disc__hero">
        <div class="disc__hero-banner">
          <div class="disc__hero-art" aria-hidden="true">
            <span
              v-for="g in HERO_GAMES"
              :key="g.id"
              class="disc__hero-shot"
              :style="{ backgroundImage: `url(${heroImg(g.id)})` }"
            />
          </div>
          <div class="disc__hero-copy">
            <h1 class="disc__title">
              <span class="disc__title-main">{{ tt("Keşfet") }}</span>
            </h1>
            <p class="disc__lead">
              {{ tt("Canlı oturumlar, bitirme anları ve başarımlar — topluluğun nabzı buradan. Beğendiğini arkadaş ekle.") }}
            </p>
            <div
              v-if="!loading && !errorMsg && liveCount"
              class="disc__hero-meta"
            >
              <span class="disc__meta-pill disc__meta-pill--live">
                <span class="disc__live-dot" />
                {{ liveCount }} {{ tt("canlı") }}
              </span>
            </div>
          </div>
        </div>
      </header>
      </DiscoverWeeklyRiser>

      <p v-if="toast" class="disc__toast" role="status">{{ toast }}</p>

      <DiscoverKesfetSkeleton v-if="loading" />
      <p v-else-if="errorMsg" class="disc__state disc__state--err">
        {{ errorMsg }}
      </p>

      <template v-else>
        <section
          v-if="scoreboardTop.length || meCard"
          class="disc__section disc__section--board"
          aria-labelledby="disc-board"
        >
          <div class="disc__section-head disc__section-head--row">
            <h2 id="disc-board" class="disc__h2">
              <v-icon icon="mdi-trophy-outline" size="20" />
              {{ tt("En İyi Oyuncular") }}
            </h2>
            <NuxtLink
              to="/rehber/siralama-algoritmasi"
              class="disc__board-how"
              :aria-label="tt('Sıralama nasıl hesaplanıyor?')"
            >
              <v-icon icon="mdi-help-circle-outline" size="16" />
              <span class="disc__board-how-full">{{ tt("Sıralama nasıl hesaplanıyor?") }}</span>
              <span class="disc__board-how-short">{{ tt("Nasıl hesaplanır?") }}</span>
            </NuxtLink>
          </div>
          <p
            v-if="meCard && meCard.rankPoints == null"
            class="disc__board-hint"
          >
            {{ tt("Puanın henüz hesaplanmadı — Steam, PlayStation veya Xbox hesabını bağlayıp Panel → Özet sayfasını bir kez açman yeterli; puanın arka planda otomatik hesaplanır, kart oluşturman gerekmez.") }}
          </p>
          <ol
            class="disc__podium"
            :class="{ 'disc__podium--list': scoreboardTop.length > 3 }"
          >
            <li
              v-for="(p, place) in scoreboardTop"
              :key="`board-${p.uid}`"
              class="disc__podium-card"
              :class="{
                'disc__podium-card--self': p.isSelf,
                'disc__podium-card--fire k-dark': place === 0,
              }"
              :data-place="place + 1"
            >
              <DiscoverRankFireBg v-if="place === 0" />
              <NuxtLink :to="`/oyuncu/${p.uid}`" class="disc__podium-link">
                <span class="disc__podium-place" aria-hidden="true">
                  {{ place + 1 }}.
                </span>
                <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="disc__av disc__av--lg" />
                <div class="disc__podium-meta">
                  <strong>
                    {{ p.displayName }}
                    <em v-if="p.isSelf" class="disc__you-tag">{{ tt("Sen") }}</em>
                  </strong>
                  <span v-if="p.badgeTop.length || p.badgeLevel" class="disc__badges">
                    <span v-if="p.badgeLevel" class="disc__lv" :title="tt(`Rozet seviyesi {0}`, [p.badgeLevel])">{{ tt("Seviye") }} {{ p.badgeLevel }}</span>
                    <BadgeMedal v-for="b in p.badgeTop" :key="b.id" :id="b.id" :t="b.t" :size="20" />
                    <span v-if="p.badgeMore" class="disc__badges-more" :title="tt(`{0} rozet daha`, [p.badgeMore])">+{{ p.badgeMore }}</span>
                  </span>
                </div>
                <div class="disc__podium-score">
                  <b>{{ formatPoints(p.rankPoints) }}<span class="sr-only"> {{ tt("puan") }}</span></b>
                </div>
              </NuxtLink>
            </li>
          </ol>
        </section>

        <DiscoverActivities />

        <section
          v-if="richBoard.length"
          class="disc__section disc__section--board disc__section--rich"
          aria-labelledby="disc-rich"
        >
          <div class="disc__section-head disc__section-head--row">
            <h2 id="disc-rich" class="disc__h2">
              <v-icon icon="mdi-diamond-stone" size="20" />
              {{ tt("En Zengin Kütüphane") }}
            </h2>
          </div>
          <ol class="disc__podium disc__podium--list disc__rich-grid">
            <li
              v-for="(p, place) in richBoard"
              :key="`rich-${p.uid}`"
              class="disc__podium-card"
              :class="{
                'disc__podium-card--self': p.isSelf,
                'disc__podium-card--money k-dark': place === 0,
              }"
              :data-place="place + 1"
              :style="{ '--rich-w': `${richBarPct(place, p.cents)}%` }"
            >
              <DiscoverRichMoneyBg v-if="place === 0" />
              <NuxtLink :to="`/oyuncu/${p.uid}`" class="disc__podium-link">
                <span class="disc__podium-place" aria-hidden="true">
                  {{ place + 1 }}.
                </span>
                <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="disc__av disc__av--lg" />
                <div class="disc__podium-meta">
                  <strong>
                    {{ p.displayName }}
                    <em v-if="p.isSelf" class="disc__you-tag">{{ tt("Sen") }}</em>
                  </strong>
                  <span class="disc__podium-grade disc__rich-icons">
                    <v-icon
                      v-for="ic in p.icons"
                      :key="ic"
                      :icon="ic"
                      size="14"
                    />
                  </span>
                </div>
                <div class="disc__podium-score">
                  <em>{{ tt("Değer") }}</em>
                  <b>{{ formatLibValue(p.cents) }}</b>
                </div>
              </NuxtLink>
            </li>
          </ol>
        </section>

        <section
          v-if="friendRequestsIn.length"
          class="disc__section disc__section--req"
          aria-labelledby="disc-req"
        >
          <div class="disc__section-head">
            <h2 id="disc-req" class="disc__h2">
              <v-icon icon="mdi-account-multiple-plus-outline" size="20" />
              {{ tt("Gelen istekler") }}
            </h2>
          </div>
          <div class="disc__req-row">
            <article
              v-for="p in friendRequestsIn"
              :key="`req-${p.uid}`"
              class="disc__req"
            >
              <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="disc__av disc__av--lg" />
              <div class="disc__req-meta">
                <strong>{{ p.displayName }}</strong>
                <span>{{ tt("Seni arkadaş eklemek istiyor") }}</span>
              </div>
              <div class="disc__req-actions">
                <button
                  type="button"
                  class="disc__btn disc__btn--ok disc__btn--sm"
                  :disabled="busyUid === p.uid"
                  @click="onFriendAction(p.uid, 'accept')"
                >
                  <v-icon icon="mdi-check" size="15" />
                  {{ tt("Kabul et") }}
                </button>
                <button
                  type="button"
                  class="disc__btn disc__btn--sm"
                  :disabled="busyUid === p.uid"
                  @click="onFriendAction(p.uid, 'cancel')"
                >
                  <v-icon icon="mdi-close" size="15" />
                  {{ tt("Reddet") }}
                </button>
              </div>
            </article>
          </div>
        </section>

        <section
          v-if="liveNow.length"
          class="disc__section"
          aria-labelledby="disc-live"
        >
          <div class="disc__section-head">
            <h2 id="disc-live" class="disc__h2">
              <span class="disc__live-dot" aria-hidden="true" />
              {{ tt("Şu an canlıda") }}
            </h2>
          </div>
          <div class="disc__live-rail">
            <article
              v-for="(g, gi) in liveSplit.groups"
              :key="`live-g-${g.key}`"
              class="disc__live-group"
              :style="{ '--i': gi }"
            >
              <img
                v-if="g.appId && !liveBroken[g.appId]"
                class="disc__live-game"
                :src="liveImgSrc(g.appId)"
                :alt="g.name"
                loading="lazy"
                @error="onLiveImgError(g.appId)"
              />
              <img
                v-else-if="g.icon"
                class="disc__live-game disc__live-game--console"
                :src="g.icon"
                :alt="g.name"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <div class="disc__live-group-copy">
                <strong>{{ g.name }}</strong>
                <div class="disc__live-group-people">
                  <span class="disc__live-stack">
                    <NuxtLink
                      v-for="p in g.players.slice(0, 5)"
                      :key="`lg-${g.key}-${p.uid}`"
                      :to="`/oyuncu/${p.uid}`"
                      :title="p.displayName"
                      class="disc__live-stack-av"
                    >
                      <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="disc__av" />
                    </NuxtLink>
                  </span>
                  <span class="disc__live-group-names">
                    {{ livePlayerNames(g) }} {{ tt("birlikte oynuyor") }}
                  </span>
                </div>
              </div>
              <span
                v-if="groupLiveCount(g) != null"
                class="disc__live-count"
                :title="tt('Steam\'de şu an bu oyunu oynayan kişi sayısı')"
              >
                <span class="disc__live-count-badge">
                  <span class="disc__live-count-dot" aria-hidden="true" />
                  {{ tt("Canlı") }}
                </span>
                {{ fmtCount(groupLiveCount(g)!) }} {{ tt("kişi oynuyor") }}
              </span>
            </article>
            <NuxtLink
              v-for="(p, i) in liveSplit.singles"
              :key="`live-${p.uid}`"
              :to="`/oyuncu/${p.uid}`"
              class="disc__live"
              :style="{ '--i': i }"
            >
              <div class="disc__live-av">
                <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="disc__av disc__av--xl" />
                <span class="disc__live-ring" aria-hidden="true" />
              </div>
              <div class="disc__live-copy">
                <strong>{{ p.displayName }}</strong>
                <p>{{ p.playingNow }}</p>
                <div class="disc__live-foot">
                  <span class="disc__live-src">
                    <v-icon :icon="LIVE_SRC[p.playingPlatform || 'steam'].icon" size="13" />
                    {{ LIVE_SRC[p.playingPlatform || "steam"].label }}
                  </span>
                  <span
                    v-if="liveCountOf(p) != null"
                    class="disc__live-count disc__live-count--sm"
                    :title="tt('Steam\'de şu an bu oyunu oynayan kişi sayısı')"
                  >
                    <span class="disc__live-count-dot" aria-hidden="true" />
                    {{ fmtCount(liveCountOf(p)!) }} {{ tt("kişi") }}
                  </span>
                </div>
              </div>
              <img
                v-if="p.playingPlatform === 'steam' && p.playingAppId && !liveBroken[p.playingAppId]"
                class="disc__live-game"
                :src="liveImgSrc(p.playingAppId)"
                :alt="p.playingNow || ''"
                loading="lazy"
                @error="onLiveImgError(p.playingAppId)"
              />
              <img
                v-else-if="p.playingPlatform !== 'steam' && p.playingIcon && !consoleImgBroken[p.uid]"
                class="disc__live-game disc__live-game--console"
                :src="p.playingIcon"
                :alt="p.playingNow || ''"
                loading="lazy"
                referrerpolicy="no-referrer"
                @error="consoleImgBroken[p.uid] = true"
              />
            </NuxtLink>
          </div>
        </section>

        <section
          class="disc__section disc__section--feed"
          aria-labelledby="disc-feed"
        >
          <div class="disc__section-head disc__section-head--row">
            <h2 id="disc-feed" class="disc__h2 disc__h2--feed">
              <v-icon icon="mdi-timeline-text" size="22" class="disc__h2-ico" />
              <span class="disc__h2-shine">{{ tt("Akış") }}</span>
            </h2>
            <NuxtLink
              v-if="feedHasMore || feed.length"
              to="/kesfet/akis"
              class="disc__section-more"
            >
              {{ tt("Tümünü gör") }}
              <v-icon icon="mdi-arrow-right" size="16" />
            </NuxtLink>
          </div>
          <div
            v-if="feedPreview.length"
            class="disc__feed disc__feed--compact"
          >
            <DiscoverFeedRow
              v-for="(item, i) in feedPreview"
              :key="item.id"
              :item="item"
              :index="i"
            />
          </div>
          <div v-else class="disc__empty-card">
            <v-icon icon="mdi-timeline-clock-outline" size="36" />
            <strong>{{ tt("Son günlerde başarım yok") }}</strong>
            <span>
              {{ tt("Bağlı platformların taranıyor olabilir — az sonra dolacak. Bitirmeler için Tümünü gör.") }}
            </span>
          </div>
        </section>

        <section
          class="disc__section disc__section--ach"
          aria-labelledby="disc-ach"
        >
          <div class="disc__section-head">
            <h2 id="disc-ach" class="disc__h2">
              <v-icon icon="mdi-flag-checkered" size="22" />
              {{ tt("Son bitirilen oyunlar") }}
            </h2>
          </div>
          <div v-if="achievements.length" class="disc__ach-grid">
            <article
              v-for="(a, i) in achievements"
              :key="a.id"
              class="disc__ach-card"
              :data-kind="a.kind"
              :style="{ '--i': i }"
            >
              <div class="disc__ach-banner k-dark">
                <img
                  v-if="
                    !coverExhausted(`ach:${a.id}`, a) &&
                    coverSrc(`ach:${a.id}`, a)
                  "
                  class="disc__banner-img"
                  :src="coverSrc(`ach:${a.id}`, a)"
                  alt=""
                  loading="lazy"
                  @error="onCoverError(`ach:${a.id}`, a)"
                />
                <div
                  v-else-if="a.kind === 'psn_level'"
                  class="disc__ach-fallback"
                  aria-hidden="true"
                >
                  <v-icon icon="mdi-sony-playstation" class="disc__ach-fallback-ico" />
                </div>
                <div class="disc__ach-veil" />
                <span class="disc__ach-badge">
                  <v-icon
                    :icon="
                      a.kind === 'psn_level'
                        ? 'mdi-sony-playstation'
                        : 'mdi-trophy'
                    "
                    size="14"
                  />
                  {{ a.kind === "psn_level" ? tt("Başarım") : tt("Bitirme") }}
                </span>
                <div class="disc__ach-body">
                  <div class="disc__feed-who">
                    <DiscoverAvatar :src="a.photoURL" :name="a.displayName" class="disc__av disc__av--sm" />
                    <strong>{{ a.displayName }}</strong>
                  </div>
                  <p class="disc__ach-social">
                    <template v-if="a.kind === 'psn_level'">
                      {{ tt("Bu oyuncu") }}
                      <em>{{ a.title }}</em>
                    </template>
                    <template v-else>
                      {{ tt("Bu oyuncu") }} <em>{{ a.subtitle.toLowerCase() }}</em>
                    </template>
                  </p>
                  <h3 v-if="a.kind === 'completed'">{{ a.title }}</h3>
                  <p v-if="a.kind === 'psn_level'" class="disc__ach-sub">
                    {{ a.subtitle }}
                  </p>
                </div>
              </div>
            </article>
          </div>
          <div v-else class="disc__empty-card">
            <v-icon icon="mdi-trophy-outline" size="36" />
            <strong>{{ tt("Başarım henüz yok") }}</strong>
            <span
              >{{ tt("PSN bağlayanlar veya bitirme ekleyenler burada görünür.") }}</span
            >
          </div>
        </section>

        <section
          v-if="featuredPlayer || weekScorePlayer"
          class="disc__section disc__section--pins"
          aria-labelledby="disc-pins"
        >
          <div class="disc__section-head">
            <h2 id="disc-pins" class="disc__h2">{{ tt("Topluluk") }}</h2>
            <p class="disc__section-lead">
              {{ tt("Haftanın skoru ve öne çıkan oyuncu") }}
            </p>
          </div>
          <div class="disc__pins">
            <article
              v-if="featuredPlayer"
              class="disc__pin disc__pin--featured"
            >
              <span class="disc__pin-tag">{{ tt("Öne çıkan") }}</span>
              <DiscoverAvatar :src="featuredPlayer.photoURL" :name="featuredPlayer.displayName" class="disc__av disc__av--lg" />
              <div>
                <strong>{{ featuredPlayer.displayName }}</strong>
                <p v-if="featuredPlayer.playerCardScore != null">
                  {{ tt("Skor") }} {{ featuredPlayer.playerCardScore }} ·
                  {{ cardTitle(featuredPlayer.playerCardScore) }}
                </p>
              </div>
            </article>
            <article
              v-if="weekScorePlayer"
              class="disc__pin disc__pin--week"
            >
              <span class="disc__pin-tag">{{ tt("Haftanın skoru") }}</span>
              <DiscoverAvatar :src="weekScorePlayer.photoURL" :name="weekScorePlayer.displayName" class="disc__av disc__av--lg" />
              <div>
                <strong>{{ weekScorePlayer.displayName }}</strong>
                <p v-if="weekScorePlayer.playerCardScore != null">
                  {{ tt("Skor") }} {{ weekScorePlayer.playerCardScore }} ·
                  {{ cardTitle(weekScorePlayer.playerCardScore) }}
                </p>
              </div>
            </article>
          </div>
        </section>

        <section
          class="disc__section disc__section--players"
          aria-labelledby="disc-players"
        >
          <div class="disc__section-head">
            <h2 id="disc-players" class="disc__h2">{{ tt("Oyuncular") }}</h2>
            <p class="disc__section-lead">
              {{ tt("Kart puanına göre yüksekten düşüğe") }}
            </p>
          </div>
          <div v-if="players.length" class="disc__grid">
            <article
              v-for="(p, i) in players"
              :key="p.uid"
              class="disc__card"
              :class="{
                'disc__card--live': !!p.playingNow,
                'disc__card--hidden': p.modHidden,
                'disc__card--featured': p.isFeatured,
              }"
              :style="{ '--i': i }"
            >
              <NuxtLink
                :to="`/oyuncu/${p.uid}`"
                class="disc__card-hit"
                :aria-label="tt(`{0} profili`, [p.displayName])"
              >
                <div
                  v-if="playerBannerGame(p)"
                  class="disc__card-banner"
                >
                  <img
                    v-if="
                      playerBannerGame(p) &&
                      !coverExhausted(
                        `banner:${p.uid}`,
                        playerBannerGame(p)!
                      ) &&
                      coverSrc(`banner:${p.uid}`, playerBannerGame(p)!)
                    "
                    class="disc__banner-img"
                    :src="coverSrc(`banner:${p.uid}`, playerBannerGame(p)!)"
                    alt=""
                    loading="lazy"
                    @error="
                      onCoverError(`banner:${p.uid}`, playerBannerGame(p)!)
                    "
                  />
                </div>
                <div
                  v-if="p.playerCardScore != null"
                  class="disc__rank"
                  :title="tt(`Kart puanı {0}`, [p.playerCardYear || '']).trim()"
                >
                  <strong>{{ p.playerCardScore }}</strong>
                </div>
                <div
                  v-if="
                    p.isFeatured || p.isWeekScore || p.modHidden || p.modReported
                  "
                  class="disc__flags"
                >
                  <span v-if="p.isFeatured" class="disc__flag disc__flag--feat"
                    >{{ tt("Öne çıkan") }}</span
                  >
                  <span
                    v-if="p.isWeekScore"
                    class="disc__flag disc__flag--week"
                    >{{ tt("Haftanın skoru") }}</span
                  >
                  <span v-if="p.modHidden" class="disc__flag disc__flag--hide"
                    >{{ tt("Gizli") }}</span
                  >
                  <span
                    v-if="p.modReported"
                    class="disc__flag disc__flag--report"
                    >{{ tt("Bildirildi") }}</span
                  >
                </div>
                <div class="disc__card-head">
                  <DiscoverAvatar :src="p.photoURL" :name="p.displayName" class="disc__av disc__av--lg" />
                  <div class="disc__card-who">
                    <strong>{{ p.displayName }}</strong>
                    <span
                      v-if="p.steamId || p.psnOnlineId || p.youtubeChannelId"
                      class="disc__plats"
                    >
                      <v-icon v-if="p.steamId" icon="mdi-steam" size="14" />
                      <v-icon
                        v-if="p.psnOnlineId"
                        icon="mdi-sony-playstation"
                        size="14"
                      />
                      <v-icon
                        v-if="p.youtubeChannelId"
                        icon="mdi-youtube"
                        size="14"
                      />
                      <template v-if="p.psnOnlineId">{{
                        p.psnOnlineId
                      }}</template>
                    </span>
                    <span v-else class="disc__plats">@{{ p.username }}</span>
                  </div>
                </div>

                <p v-if="p.playingNow" class="disc__now">
                  <span class="disc__live-dot" />
                  <span class="disc__now-src">Steam</span>
                  {{ p.playingNow }}
                </p>

                <div
                  v-if="
                    p.playerCardScore != null ||
                    p.psnTrophyLevel ||
                    p.completedGames.length
                  "
                  class="disc__card-stats"
                >
                  <span
                    v-if="p.playerCardScore != null"
                    class="disc__stat-score"
                  >
                    <v-icon
                      icon="mdi-card-account-details-outline"
                      size="13"
                    />
                    {{ tt("Kart puanı") }} {{ p.playerCardScore }} ·
                    {{ cardTitle(p.playerCardScore) }}
                  </span>
                  <span v-if="p.psnTrophyLevel">
                    <v-icon icon="mdi-trophy-outline" size="13" />
                    Lv {{ p.psnTrophyLevel }}
                  </span>
                  <span v-if="p.completedGames.length">
                    <v-icon icon="mdi-flag-checkered" size="13" />
                    {{ p.completedGames.length }}{{ tt("+ bitirme") }}
                  </span>
                </div>

                <div
                  v-if="p.currentGames.length || p.completedGames.length"
                  class="disc__thumbs"
                >
                  <img
                    v-for="g in [
                      ...p.currentGames,
                      ...p.completedGames,
                    ].slice(0, 4)"
                    :key="`${p.uid}-${g.id}-${coverFailIndex[thumbKey(p.uid, g.id)] || 0}`"
                    :src="coverSrc(thumbKey(p.uid, g.id), g)"
                    :alt="g.name"
                    :title="g.name"
                    loading="lazy"
                    @error="onCoverError(thumbKey(p.uid, g.id), g)"
                  />
                </div>
              </NuxtLink>

              <div class="disc__card-actions" @click.stop>
                <button
                  v-if="p.friendStatus === 'none'"
                  type="button"
                  class="disc__btn disc__btn--ok"
                  :disabled="busyUid === p.uid"
                  @click="onFriendAction(p.uid, 'add')"
                >
                  <v-icon icon="mdi-account-plus-outline" size="16" />
                  {{ tt("Arkadaş ekle") }}
                </button>
                <button
                  v-else-if="p.friendStatus === 'pending_out'"
                  type="button"
                  class="disc__btn"
                  :disabled="busyUid === p.uid"
                  @click="onFriendAction(p.uid, 'cancel')"
                >
                  {{ tt("İstek gönderildi") }}
                </button>
                <button
                  v-else-if="p.friendStatus === 'pending_in'"
                  type="button"
                  class="disc__btn disc__btn--ok"
                  :disabled="busyUid === p.uid"
                  @click="onFriendAction(p.uid, 'accept')"
                >
                  <v-icon icon="mdi-check" size="16" />
                  {{ tt("İsteği kabul et") }}
                </button>
                <span
                  v-else
                  class="disc__btn disc__btn--friends"
                  aria-hidden="true"
                >
                  <v-icon icon="mdi-account-check" size="16" />
                  {{ tt("Arkadaşlar") }}
                </span>
              </div>

              <div
                v-if="canModerate && (isManager || isOwner)"
                class="disc__mod"
                @click.stop
              >
                <button
                  v-if="!p.modHidden"
                  type="button"
                  class="disc__mod-btn"
                  :disabled="modBusy"
                  :title="tt('Keşfet’ten gizle (bayrak)')"
                  @click="onModAction(p.uid, 'hide')"
                >
                  <v-icon icon="mdi-eye-off-outline" size="15" />
                  {{ tt("Gizle") }}
                </button>
                <button
                  v-else
                  type="button"
                  class="disc__mod-btn"
                  :disabled="modBusy"
                  @click="onModAction(p.uid, 'unhide')"
                >
                  <v-icon icon="mdi-eye-outline" size="15" />
                  {{ tt("Göster") }}
                </button>
                <button
                  v-if="!p.modReported"
                  type="button"
                  class="disc__mod-btn"
                  :disabled="modBusy"
                  @click="onModAction(p.uid, 'report')"
                >
                  <v-icon icon="mdi-flag-outline" size="15" />
                  {{ tt("Bildir") }}
                </button>
                <button
                  v-else-if="isOwner"
                  type="button"
                  class="disc__mod-btn"
                  :disabled="modBusy"
                  @click="onModAction(p.uid, 'clearReport')"
                >
                  <v-icon icon="mdi-flag-remove-outline" size="15" />
                  {{ tt("Bildirimi temizle") }}
                </button>
                <template v-if="isOwner">
                  <button
                    v-if="!p.isFeatured"
                    type="button"
                    class="disc__mod-btn disc__mod-btn--pin"
                    :disabled="modBusy"
                    @click="onModAction(p.uid, 'feature')"
                  >
                    <v-icon icon="mdi-pin-outline" size="15" />
                    {{ tt("Öne çıkar") }}
                  </button>
                  <button
                    v-else
                    type="button"
                    class="disc__mod-btn disc__mod-btn--pin"
                    :disabled="modBusy"
                    @click="onModAction(p.uid, 'unfeature')"
                  >
                    <v-icon icon="mdi-pin-off-outline" size="15" />
                    {{ tt("Pin kaldır") }}
                  </button>
                  <button
                    v-if="!p.isWeekScore"
                    type="button"
                    class="disc__mod-btn disc__mod-btn--pin"
                    :disabled="modBusy"
                    @click="onModAction(p.uid, 'week')"
                  >
                    <v-icon icon="mdi-star-outline" size="15" />
                    {{ tt("Haftanın skoru") }}
                  </button>
                  <button
                    v-else
                    type="button"
                    class="disc__mod-btn disc__mod-btn--pin"
                    :disabled="modBusy"
                    @click="onModAction(p.uid, 'unweek')"
                  >
                    <v-icon icon="mdi-star-off-outline" size="15" />
                    {{ tt("Skor pin kaldır") }}
                  </button>
                </template>
              </div>
            </article>
          </div>
          <div v-else class="disc__empty-card">
            <v-icon icon="mdi-account-search-outline" size="36" />
            <strong>{{ tt("Başka oyuncu yok") }}</strong>
            <span>{{ tt("Platform bağlı oyuncular burada görünür.") }}</span>
          </div>
        </section>

      </template>

    </main>
  </div>
</template>

<style scoped>
.disc__ach-sync {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

.disc {
  --disc-ink: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  --disc-muted: color-mix(in oklab, #8b97a8 var(--tk), #0b1220);
  --disc-faint: color-mix(in oklab, #5b6778 var(--tk), #0b1220);
  --disc-line: rgba(148, 163, 184, 0.16);
  --disc-accent: color-mix(in srgb, #34d399 var(--gk), var(--gb));
  --disc-accent-soft: color-mix(in srgb, #6ee7b7 var(--gk), var(--gb));
  --disc-card: color-mix(in srgb, rgba(8, 12, 20, 0.78) var(--dk), rgb(255 255 255 / 0.78));
  position: relative;
  min-height: 100vh;
  color: var(--disc-ink);
  background: color-mix(in srgb, #04070d var(--dk), #fff);
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
}

.disc__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;
}

.disc__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.22;
  filter: saturate(0.7) contrast(1.05);
  transform: scale(1.04);
}

.disc__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(180deg, color-mix(in srgb, rgba(4, 7, 13, 0.35) var(--dk), rgb(245 247 250 / 0.45)) 0%, color-mix(in srgb, #04070d var(--dk), rgb(245 247 250 / 1)) 78%),
    radial-gradient(80% 50% at 12% -10%, color-mix(in srgb, rgba(52, 211, 153, 0.18) var(--gk), rgb(37 99 235 / 0.18)), transparent 55%),
    radial-gradient(60% 40% at 92% 8%, rgba(56, 189, 248, 0.12), transparent 50%);
}

.disc__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(60px);
  opacity: 0.35;
  animation: disc-drift 14s ease-in-out infinite alternate;
}

.disc__glow--a {
  width: 28rem;
  height: 18rem;
  top: -4rem;
  left: -6rem;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.disc__glow--b {
  width: 22rem;
  height: 16rem;
  top: 10%;
  right: -5rem;
  background: rgba(56, 189, 248, 0.22);
  animation-delay: -4s;
}

@keyframes disc-drift {
  from {
    transform: translate3d(0, 0, 0);
  }
  to {
    transform: translate3d(2rem, 1.2rem, 0);
  }
}

.disc__nav,
.disc__main {
  position: relative;
}

/* Nav, main’den üstte olmalı — bildirim dropdown hero’nun altında kalmasın */
.disc__nav {
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 1rem 1.25rem;
}

.disc__nav-end {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  flex-shrink: 0;
}

.disc__menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.16);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.72) var(--dk), rgb(255 255 255 / 0.72));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
  position: relative;
  z-index: 60;
}

.disc__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  color: inherit;
  text-decoration: none;
}

.disc__logo {
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.16);
  box-shadow: 0 0 0 3px color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.disc__brand-text {
  display: grid;
  gap: 0.05rem;
  line-height: 1.1;
}

.disc__brand-text strong {
  font-size: 0.98rem;
  font-weight: 850;
  letter-spacing: -0.03em;
}

.disc__brand-text small {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--disc-accent);
}

.disc__nav-links {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.disc__nav-links a {
  color: var(--disc-muted);
  text-decoration: none;
  font-size: 0.86rem;
  font-weight: 700;
  transition: color 0.15s ease;
}

.disc__nav-links a:hover {
  color: var(--disc-ink);
}

.disc__nav-panel {
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--disc-line);
  background: rgb(var(--ink) / 0.03);
}

.disc__cta-sm {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: var(--disc-accent-soft) !important;
  text-decoration: none;
  font-weight: 800;
}

.disc__nav-sheet {
  display: none;
}

@media (max-width: 720px) {
  .disc__menu-btn {
    display: inline-flex;
  }

  .disc__nav-links--desktop {
    display: none !important;
  }

  .disc__nav-sheet {
    display: flex;
    flex-direction: column;
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    min-height: 100dvh;
    z-index: 50;
    padding: 1.15rem 1.25rem 2rem;
    background: color-mix(in srgb, #070b14 var(--dk), #fff);
    box-sizing: border-box;
  }

  .disc__nav-sheet__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .disc__nav-sheet__links {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    flex: 1;
  }

  .disc__nav-sheet__links a {
    display: flex;
    align-items: center;
    padding: 1rem 1rem;
    border-radius: 0.9rem;
    color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
    text-decoration: none;
    font-size: 1.15rem;
    font-weight: 750;
    letter-spacing: -0.02em;
    border: 1px solid rgb(var(--ink) / 0.08);
    background: rgb(var(--ink) / 0.03);
  }

  .disc__nav-sheet__links a:hover {
    background: rgb(var(--ink) / 0.06);
  }

  .disc__nav-sheet__links .disc__cta-sm {
    justify-content: center;
    margin-top: 0.75rem;
    min-height: 3rem;
    border-radius: 0.9rem;
    color: color-mix(in srgb, #04150e var(--gk), #fff) !important;
    background: linear-gradient(
      135deg,
      color-mix(in srgb, #6ee7b7 var(--gk), var(--gb)) 0%,
      color-mix(in srgb, #34d399 var(--gk), var(--gb)) 45%,
      color-mix(in srgb, #10b981 var(--gk), var(--gb)) 100%
    ) !important;
    border: 1px solid rgb(var(--ink) / 0.22);
    box-shadow:
      0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.25) var(--gk), rgb(37 99 235 / 0.25)),
      0 8px 20px color-mix(in srgb, rgba(16, 185, 129, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  }

  .disc__nav-sheet__links .disc__cta-sm :deep(.v-icon) {
    color: #04150e;
  }

  .disc__nav-sheet__prefs {
    margin-top: auto;
    padding-top: 1.25rem;
    padding-bottom: env(safe-area-inset-bottom, 0);
  }
}

.disc__main {
  z-index: 1;
  max-width: max(1180px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.35rem 1.25rem 4rem;
}

.disc__hero {
  margin-bottom: 1.35rem;
  animation: disc-rise 0.55s ease both;
}

.disc__hero-banner {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.5rem;
  align-items: stretch;
  padding: 1.6rem 1.5rem 1.7rem;
  border-radius: 1.6rem;
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.22) var(--gk), rgb(37 99 235 / 0.22));
  background:
    linear-gradient(135deg, rgba(8, 24, 18, 0.92), rgba(6, 10, 18, 0.88)),
    radial-gradient(90% 80% at 0% 0%, color-mix(in srgb, rgba(52, 211, 153, 0.22) var(--gk), rgb(37 99 235 / 0.22)), transparent 55%),
    radial-gradient(70% 60% at 100% 100%, rgba(56, 189, 248, 0.12), transparent 50%);
  box-shadow:
    0 20px 50px rgb(0 0 0 / calc(0.35 * var(--sh))),
    inset 0 1px 0 rgb(var(--ink) / 0.05);
  overflow: hidden;
  position: relative;
}

.disc__hero-banner::after {
  content: "";
  position: absolute;
  inset: auto -10% -40% 40%;
  height: 70%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, rgba(52, 211, 153, 0.18) var(--gk), rgb(37 99 235 / 0.18)),
    transparent 70%
  );
  pointer-events: none;
}

/* Oyun görselleri: eğik şeritler, soldan sağa okunaklılık için koyulaşır */
.disc__hero-art {
  position: absolute;
  inset: 0;
  z-index: 0;
  display: flex;
  gap: 6px;
  margin: 0 -3rem 0 -1rem;
  pointer-events: none;
}

.disc__hero-shot {
  flex: 1 1 0;
  min-width: 0;
  background-size: cover;
  background-position: center;
  transform: skewX(-12deg) scale(1.05);
  opacity: 0.85;
  filter: saturate(1.1) contrast(1.05);
  animation: disc-hero-pan 22s ease-in-out infinite alternate;
}

.disc__hero-shot:nth-child(2) { animation-delay: -4s; }
.disc__hero-shot:nth-child(3) { animation-delay: -8s; }
.disc__hero-shot:nth-child(4) { animation-delay: -12s; }
.disc__hero-shot:nth-child(5) { animation-delay: -16s; }

@keyframes disc-hero-pan {
  from { background-position: 35% 50%; }
  to { background-position: 65% 50%; }
}

.disc__hero-art::after {
  content: "";
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      90deg,
      rgba(5, 12, 12, 0.96) 0%,
      rgba(5, 12, 12, 0.82) 34%,
      rgba(5, 12, 12, 0.35) 70%,
      rgba(5, 12, 12, 0.55) 100%
    ),
    linear-gradient(0deg, rgba(5, 12, 12, 0.7), transparent 45%),
    radial-gradient(70% 90% at 0% 0%, color-mix(in srgb, rgba(52, 211, 153, 0.22) var(--gk), rgb(37 99 235 / 0.22)), transparent 60%);
}

@media (max-width: 860px) {
  .disc__hero-shot:nth-child(n + 4) {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .disc__hero-shot {
    animation: none;
  }
}

@media (max-width: 860px) {
  .disc__hero-banner {
    grid-template-columns: 1fr;
    padding: 1.35rem 1.15rem 1.4rem;
  }
}

.disc__hero-copy {
  position: relative;
  z-index: 1;
}

.disc__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.7rem;
  font-weight: 850;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--disc-accent);
}

.disc__title {
  margin: 0.55rem 0 0;
  display: grid;
  gap: 0.1rem;
}

.disc__title-brand {
  font-size: clamp(1.05rem, 2.4vw, 1.35rem);
  font-weight: 850;
  letter-spacing: -0.04em;
  color: var(--disc-accent-soft);
}

.disc__title-main {
  font-size: clamp(2.8rem, 9vw, 5rem);
  font-weight: 900;
  letter-spacing: -0.06em;
  line-height: 0.92;
  background: linear-gradient(180deg, color-mix(in oklab, #fff var(--tn), #0f172a) 20%, color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.disc__lead {
  margin: 0.95rem 0 0;
  max-width: 36rem;
  color: var(--disc-muted);
  font-size: 1.02rem;
  line-height: 1.55;
  font-weight: 550;
}

.disc__hero-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 1.1rem;
}

.disc__meta-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--disc-line);
  background: rgb(var(--ink) / 0.03);
  color: var(--disc-muted);
  font-size: 0.75rem;
  font-weight: 750;
}

.disc__meta-pill--live {
  border-color: rgba(52, 211, 153, 0.35);
  color: var(--disc-accent-soft);
  background: rgba(52, 211, 153, 0.08);
}

.disc__meta-pill--gold {
  border-color: rgba(251, 191, 36, 0.35);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  background: rgba(251, 191, 36, 0.08);
}

.disc__hero-panels {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
  align-content: center;
}

@media (max-width: 860px) {
  .disc__hero-panels {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.disc__hero-panel {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
  padding: 1rem 0.55rem;
  border-radius: 1.05rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--shade) / calc(0.28 * var(--sh)));
  backdrop-filter: blur(10px) saturate(1.2);
  -webkit-backdrop-filter: blur(10px) saturate(1.2);
  text-align: center;
}

.disc__hero-panel strong {
  font-size: 1.35rem;
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1;
}

.disc__hero-panel span {
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--disc-faint);
}

.disc__hero-panel--live {
  color: var(--disc-accent-soft);
  border-color: rgba(52, 211, 153, 0.35);
  background:
    linear-gradient(rgba(5, 12, 12, 0.62), rgba(5, 12, 12, 0.62)),
    rgba(52, 211, 153, 0.12);
}

.disc__hero-panel--done {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(96, 165, 250, 0.35);
  background:
    linear-gradient(rgba(5, 12, 12, 0.62), rgba(5, 12, 12, 0.62)),
    rgba(59, 130, 246, 0.12);
}

.disc__hero-panel--trophy {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  border-color: rgba(251, 191, 36, 0.38);
  background:
    linear-gradient(rgba(5, 12, 12, 0.62), rgba(5, 12, 12, 0.62)),
    rgba(251, 191, 36, 0.12);
}

.disc__toast {
  position: sticky;
  top: 0.75rem;
  z-index: 5;
  width: fit-content;
  margin: 0 0 1rem;
  padding: 0.55rem 0.95rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border: 1px solid color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #bbf7d0 var(--ck), #247148);
  font-size: 0.85rem;
  font-weight: 750;
  animation: disc-rise 0.25s ease both;
}

.disc__state {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-height: 12rem;
  color: var(--disc-muted);
  font-weight: 700;
}

.disc__state--err {
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}

.disc__section {
  margin-top: 2.15rem;
  animation: disc-rise 0.55s ease both;
  animation-delay: 0.08s;
}

.disc__section-head {
  display: grid;
  gap: 0.25rem;
  margin-bottom: 0.85rem;
}

.disc__section-head--row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.disc__section-more {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  font-size: 0.82rem;
  font-weight: 750;
  color: color-mix(in oklab, rgba(110, 231, 183, 0.92) var(--gk), color-mix(in srgb, var(--gt) 100%, transparent));
  text-decoration: none;
}

.disc__section-more:hover {
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}

.disc__h2 {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  font-size: 1.2rem;
  font-weight: 850;
  letter-spacing: -0.03em;
}

.disc__h2--feed {
  gap: 0.5rem;
}

.disc__h2--feed .disc__h2-ico {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  filter: drop-shadow(0 0 10px rgba(105, 240, 174, 0.35));
}

.disc__h2-shine {
  background: linear-gradient(
    105deg,
    color-mix(in oklab, #ffffff var(--tn), #0f172a) 0%,
    color-mix(in oklab, #a7f3d0 var(--gk), var(--gt)) 28%,
    color-mix(in oklab, #69f0ae var(--gk), var(--gt)) 48%,
    color-mix(in oklab, #e8fff5 var(--tn), #0f172a) 62%,
    color-mix(in oklab, #86efac var(--ck), #02743f) 82%,
    color-mix(in oklab, #ffffff var(--tn), #0f172a) 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  animation: disc-feed-shimmer 2.4s linear infinite;
}

@keyframes disc-feed-shimmer {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -120% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .disc__h2-shine {
    animation: none;
    background: linear-gradient(180deg, #fff 20%, color-mix(in srgb, #a7f3d0 var(--gk), var(--gb)) 100%);
    background-size: 100% 100%;
  }
}

.disc__section-lead {
  margin: 0;
  color: var(--disc-faint);
  font-size: 0.88rem;
  font-weight: 600;
}

.disc__live-dot {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 999px;
  background: var(--disc-accent);
  box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.18);
  animation: disc-pulse 1.6s ease-in-out infinite;
}

@keyframes disc-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.85);
  }
}

@keyframes disc-rise {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.disc__live-rail {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.85rem;
  padding: 0.15rem 0 0.5rem;
}

@media (min-width: 700px) {
  .disc__live-rail {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.disc__live {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
  padding: 0.9rem 1rem;
  border-radius: 1.15rem;
  border: 1px solid rgba(52, 211, 153, 0.32);
  background:
    radial-gradient(120% 100% at 0% 0%, rgba(52, 211, 153, 0.16), transparent 55%),
    color-mix(in srgb, rgba(6, 18, 14, 0.88) var(--dk), rgb(255 255 255 / 0.88));
  scroll-snap-align: start;
  animation: disc-rise 0.45s ease both;
  animation-delay: calc(var(--i, 0) * 0.05s);
  text-decoration: none;
  color: inherit;
  transition:
    border-color 0.15s ease,
    transform 0.15s ease;
}

/* Aynı oyunu oynayan 2+ kişi */
.disc__live-group {
  display: flex;
  align-items: center;
  gap: 1rem;
  min-width: 0;
  padding: 0.75rem 1rem;
  border-radius: 1.15rem;
  border: 1px solid rgba(52, 211, 153, 0.4);
  background:
    radial-gradient(90% 140% at 0% 50%, rgba(52, 211, 153, 0.18), transparent 60%),
    color-mix(in srgb, rgba(6, 18, 14, 0.9) var(--dk), rgb(255 255 255 / 0.9));
  animation: disc-rise 0.45s ease both;
  animation-delay: calc(var(--i, 0) * 0.05s);
}
.disc__live-group .disc__live-game {
  width: 7.5rem;
  order: -1;
}
.disc__live-group-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.disc__live-group-copy strong {
  font-size: 0.98rem;
  font-weight: 850;
  color: var(--disc-accent-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.disc__live-group-people {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
}
.disc__live-stack {
  display: inline-flex;
  flex-shrink: 0;
}
.disc__live-stack-av {
  display: grid;
  line-height: 0;
  border-radius: 999px;
  box-shadow: 0 0 0 2px rgb(6 18 14 / calc(0.95 * var(--sh)));
  transition: transform 0.15s ease;
}
.disc__live-stack-av + .disc__live-stack-av {
  margin-left: -0.55rem;
}
.disc__live-stack-av:hover {
  transform: translateY(-2px);
  z-index: 1;
}
.disc__live-stack-av .disc__av {
  width: 1.9rem;
  height: 1.9rem;
}
.disc__live-group-names {
  min-width: 0;
  font-size: 0.8rem;
  font-weight: 650;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.85) var(--tn), rgb(11 18 32 / 1));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.disc__live-count {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  flex-shrink: 0;
  padding: 0.32rem 0.8rem 0.32rem 0.65rem;
  border-radius: 999px;
  color: #fff;
  font-size: 0.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  background: #ef4444;
  box-shadow: 0 4px 14px rgb(239 68 68 / 0.3);
}
.disc__live-count-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding-right: 0.5rem;
  border-right: 1px solid rgb(var(--ink) / 0.4);
  font-size: 0.66rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.disc__live-count-dot {
  width: 0.42rem;
  height: 0.42rem;
  border-radius: 999px;
  background: #fff;
  animation: disc-live-blink 1.4s ease-in-out infinite;
}
@keyframes disc-live-blink {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.35;
  }
}
@media (prefers-reduced-motion: reduce) {
  .disc__live-count-dot {
    animation: none;
  }
}
.disc__live-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.55rem;
  margin-top: 0.3rem;
}
.disc__live-foot .disc__live-src {
  margin-top: 0;
}
.disc__live-count--sm {
  gap: 0.35rem;
  padding: 0.12rem 0.5rem;
  font-size: 0.68rem;
  box-shadow: none;
}
/* Yarım genişlikte sayaç alta iner */
@media (max-width: 1180px) {
  .disc__live-group {
    flex-wrap: wrap;
  }
  .disc__live-count {
    margin-left: auto;
  }
}

.disc__live:hover {
  border-color: rgba(52, 211, 153, 0.55);
  transform: translateY(-1px);
}

.disc__live-av {
  position: relative;
  flex-shrink: 0;
  display: grid;
  line-height: 0;
}

/* Avatara yapışık ince halka; hafifçe dışa doğru nabız atar, taşmaz */
.disc__live-ring {
  position: absolute;
  inset: -2px;
  border-radius: 999px;
  border: 2px solid rgba(52, 211, 153, 0.7);
  animation: disc-live-ring 2.2s ease-out infinite;
  pointer-events: none;
}

@keyframes disc-live-ring {
  0% {
    transform: scale(1);
    opacity: 0.9;
  }
  70%,
  100% {
    transform: scale(1.1);
    opacity: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .disc__live-ring {
    animation: none;
  }
}

.disc__live-copy strong {
  display: block;
  font-size: 0.92rem;
  font-weight: 800;
}

.disc__live-copy {
  min-width: 0;
  flex: 1;
}

.disc__live-copy p {
  margin: 0.25rem 0 0;
  color: var(--disc-accent-soft);
  font-size: 0.82rem;
  font-weight: 750;
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.disc__live-src {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  margin-top: 0.3rem;
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.02em;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.95) var(--tk), rgb(11 18 32 / 1));
}

.disc__live-game {
  width: 8.5rem;
  aspect-ratio: 460 / 215;
  height: auto;
  border-radius: 0.55rem;
  object-fit: cover;
  flex-shrink: 0;
  opacity: 0.95;
}

.disc__live-game--console {
  /* Konsol ikonları kare */
  width: 5.2rem;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  background: rgb(var(--ink) / 0.04);
}

.disc__now-src {
  display: inline-block;
  margin-right: 0.35rem;
  padding: 0.05rem 0.35rem;
  border-radius: 999px;
  background: rgba(102, 192, 244, 0.18);
  color: color-mix(in oklab, #9ed8f7 var(--ck), #00698f);
  font-size: 0.65rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  vertical-align: middle;
}

.disc__feed {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.55rem;
  width: 100%;
}

.disc__feed--compact {
  grid-template-columns: 1fr;
}

.disc__feed--compact :deep(.dff-toast),
.disc__feed--compact :deep(.dff-steam),
.disc__feed--compact :deep(.dff-epic),
.disc__feed--compact :deep(.dff-psn),
.disc__feed--compact :deep(.dff-row) {
  width: 100%;
}

.disc__feed-who {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}

.disc__feed-who strong {
  font-size: 0.88rem;
  font-weight: 800;
}

.disc__banner-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  z-index: 0;
  pointer-events: none;
}

.disc__chip {
  display: inline-flex;
  padding: 0.22rem 0.55rem;
  border-radius: 999px;
  font-size: 0.66rem;
  font-weight: 850;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: var(--disc-muted);
  background: color-mix(in srgb, rgba(4, 7, 13, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  backdrop-filter: blur(6px);
}

.disc__chip[data-type="steam_live"] {
  border-color: rgba(52, 211, 153, 0.45);
  color: var(--disc-accent-soft);
  background: rgba(52, 211, 153, 0.16);
}

.disc__chip[data-type="playing"] {
  border-color: rgba(96, 165, 250, 0.4);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  background: rgba(59, 130, 246, 0.16);
}

.disc__chip[data-type="completed"] {
  border-color: rgba(251, 191, 36, 0.45);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  background: rgba(251, 191, 36, 0.14);
}

.disc__ach-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.9rem;
}

@media (max-width: 980px) {
  .disc__ach-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .disc__ach-grid {
    grid-template-columns: 1fr;
  }
}

.disc__ach-card {
  border-radius: 1.2rem;
  overflow: hidden;
  border: 1px solid rgba(251, 191, 36, 0.22);
  background: color-mix(in srgb, #0a1018 var(--dk), #fff);
  transition:
    transform 0.15s ease,
    border-color 0.15s ease;
  animation: disc-rise 0.45s ease both;
  animation-delay: calc(var(--i, 0) * 0.04s);
}

.disc__ach-card:hover {
  transform: translateY(-2px);
  border-color: rgba(251, 191, 36, 0.45);
}

.disc__ach-card[data-kind="psn_level"] {
  border-color: rgba(96, 165, 250, 0.28);
}

/* Kupa oyunu görseli yoksa: PlayStation temalı arka plan */
.disc__ach-fallback {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background:
    radial-gradient(120% 90% at 85% 10%, rgba(37, 99, 235, 0.55), transparent 60%),
    radial-gradient(80% 70% at 0% 100%, rgba(14, 165, 233, 0.25), transparent 65%),
    linear-gradient(135deg, color-mix(in srgb, #0b1a3a var(--dk), #fff) 0%, color-mix(in srgb, #0a1226 var(--dk), #fff) 55%, color-mix(in srgb, #070c18 var(--dk), #fff) 100%);
}
.disc__ach-fallback-ico {
  position: absolute;
  right: -0.6rem;
  top: 50%;
  transform: translateY(-58%) rotate(-12deg);
  font-size: 8.5rem !important;
  color: color-mix(in oklab, rgba(147, 197, 253, 0.14) var(--tk), rgb(11 18 32 / 0.34));
}

.disc__ach-banner {
  position: relative;
  min-height: 11rem;
  padding: 0.95rem 1rem 1.05rem;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  overflow: hidden;
  background:
    radial-gradient(70% 70% at 90% 0%, rgba(251, 191, 36, 0.2), transparent 55%),
    linear-gradient(160deg, color-mix(in srgb, #1a1520 var(--dk), #fff), color-mix(in srgb, #0a1018 var(--dk), #fff));
}

.disc__ach-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(4, 7, 13, 0.2) 0%,
    rgba(4, 7, 13, 0.78) 55%,
    #04070d 100%
  );
  pointer-events: none;
}

.disc__ach-badge {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  font-size: 0.65rem;
  font-weight: 850;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  border: 1px solid rgba(251, 191, 36, 0.4);
  background: color-mix(in srgb, rgba(4, 7, 13, 0.55) var(--dk), rgb(255 255 255 / 0.55));
}

.disc__ach-card[data-kind="psn_level"] .disc__ach-badge {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
  border-color: rgba(96, 165, 250, 0.4);
}

.disc__ach-body {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 0.3rem;
}

.disc__ach-social {
  margin: 0;
  font-size: 0.86rem;
  font-weight: 650;
  line-height: 1.35;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.78) var(--tn), rgb(11 18 32 / 0.98));
}

.disc__ach-social em {
  font-style: normal;
  font-weight: 850;
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
}

.disc__ach-card[data-kind="psn_level"] .disc__ach-social em {
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.disc__ach-body h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.2;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.disc__ach-sub,
.disc__ach-body > p:not(.disc__ach-social) {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.62) var(--tn), rgb(11 18 32 / 0.82));
}

.disc__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
  gap: 1rem;
}

.disc__card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  padding: 1rem;
  border-radius: 1.2rem;
  border: 1px solid var(--disc-line);
  background:
    radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1)), transparent 55%),
    var(--disc-card);
  backdrop-filter: blur(8px);
  overflow: hidden;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    transform 0.15s ease;
  animation: disc-rise 0.45s ease both;
  animation-delay: calc(var(--i, 0) * 0.05s);
}

.disc__card-hit {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  flex: 1;
  min-width: 0;
  color: inherit;
  text-decoration: none;
}

.disc__card-hit:focus-visible {
  outline: 2px solid color-mix(in srgb, rgba(105, 240, 174, 0.65) var(--gk), rgb(37 99 235 / 0.65));
  outline-offset: 2px;
  border-radius: 0.6rem;
}

.disc__rank {
  position: absolute;
  top: 0.65rem;
  right: 0.65rem;
  z-index: 2;
  display: inline-flex;
  align-items: baseline;
  gap: 0.3rem;
  padding: 0.28rem 0.58rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgba(4, 7, 13, 0.82) var(--dk), rgb(255 255 255 / 0.82));
  backdrop-filter: blur(6px);
  font-variant-numeric: tabular-nums;
  box-shadow: 0 6px 16px rgb(0 0 0 / calc(0.35 * var(--sh)));
}

.disc__rank em {
  font-style: normal;
  font-size: 0.68rem;
  font-weight: 850;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.62) var(--tn), rgb(11 18 32 / 0.82));
}

.disc__rank strong {
  font-size: 1rem;
  font-weight: 950;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  letter-spacing: -0.02em;
}

.disc__rank span {
  white-space: nowrap;
  font-size: 0.72rem;
  font-weight: 850;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}

.disc__card-banner {
  position: absolute;
  inset: 0 0 auto 0;
  height: 4.5rem;
  overflow: hidden;
  opacity: 0.35;
  mask-image: linear-gradient(180deg, #000 20%, transparent);
  pointer-events: none;
}

.disc__card-banner .disc__banner-img {
  opacity: 1;
}

.disc__card-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.disc__card-stats span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  border: 1px solid rgba(251, 191, 36, 0.28);
  background: rgba(251, 191, 36, 0.08);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
  font-size: 0.72rem;
  font-weight: 750;
}

.disc__stat-score {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35)) !important;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.1) var(--gk), rgb(37 99 235 / 0.1)) !important;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt)) !important;
}

.disc__section--board {
  margin-top: 0.35rem;
}

.disc__board-hint {
  margin: 0 0 0.85rem;
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  border: 1px dashed rgba(148, 163, 184, 0.28);
  background: rgba(148, 163, 184, 0.06);
  color: var(--disc-muted);
  font-size: 0.82rem;
  line-height: 1.45;
}

.disc__you-tag {
  display: inline-flex;
  margin-left: 0.35rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.65rem;
  font-style: normal;
  font-weight: 850;
  vertical-align: middle;
}

.disc__podium-card--self {
  box-shadow: 0 0 0 1px color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.disc__podium {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.9rem;
}

@media (max-width: 900px) {
  .disc__podium {
    grid-template-columns: 1fr;
  }
}

.disc__podium--list {
  grid-template-columns: 1fr;
  gap: 0.6rem;
}

.disc__podium--list .disc__podium-link {
  min-height: 4.5rem;
  padding: 0.7rem 1rem;
}

.disc__podium--list .disc__podium-place {
  font-size: 1.9rem;
  min-width: 2.2rem;
}

.disc__board-how {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.8rem;
  font-weight: 750;
  text-decoration: none;
}

.disc__board-how:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.disc__podium-card {
  position: relative;
  border-radius: 1.15rem;
  border: 1px solid rgba(148, 163, 184, 0.18);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      color-mix(in srgb, rgba(105, 240, 174, 0.1) var(--gk), rgb(37 99 235 / 0.1)),
      transparent 55%
    ),
    color-mix(in srgb, rgba(8, 12, 20, 0.82) var(--dk), rgb(255 255 255 / 0.82));
  overflow: hidden;
}

.disc__podium-card[data-place="1"] {
  border-color: rgba(251, 146, 60, 0.55);
  box-shadow:
    0 0 0 1px rgba(251, 146, 60, 0.2),
    0 12px 36px rgba(234, 88, 12, 0.22);
  background: color-mix(in srgb, rgba(10, 6, 4, 0.92) var(--dk), rgb(255 255 255 / 0.92));
}

.disc__podium-card--fire .disc__podium-link,
.disc__podium-card--money .disc__podium-link {
  position: relative;
  z-index: 1;
}

/* 2. sıra: 1.'ye yakın turuncu, daha yumuşak */
.disc__podium-card[data-place="2"] {
  border-color: rgba(251, 146, 60, 0.38);
  box-shadow:
    0 0 0 1px rgba(251, 146, 60, 0.1),
    0 8px 24px rgba(234, 88, 12, 0.12);
  background:
    radial-gradient(
      110% 95% at 20% 0%,
      rgba(251, 146, 60, 0.22),
      transparent 58%
    ),
    radial-gradient(
      80% 70% at 100% 100%,
      rgba(180, 83, 9, 0.12),
      transparent 50%
    ),
    color-mix(in srgb, rgba(12, 8, 5, 0.9) var(--dk), rgb(255 255 255 / 0.9));
}

/* 3. sıra: daha sönük bronz */
.disc__podium-card[data-place="3"] {
  border-color: rgba(180, 83, 9, 0.28);
  box-shadow: 0 4px 16px rgba(120, 53, 15, 0.08);
  background:
    radial-gradient(
      100% 90% at 30% 0%,
      rgba(180, 83, 9, 0.12),
      transparent 55%
    ),
    color-mix(in srgb, rgba(10, 9, 8, 0.88) var(--dk), rgb(255 255 255 / 0.88));
}

/* 4+ : en sönük */
.disc__podium-card[data-place="4"],
.disc__podium-card[data-place="5"],
.disc__podium-card[data-place="6"],
.disc__podium-card[data-place="7"],
.disc__podium-card[data-place="8"],
.disc__podium-card[data-place="9"],
.disc__podium-card[data-place="10"] {
  border-color: rgba(148, 163, 184, 0.14);
  background:
    radial-gradient(
      90% 80% at 0% 0%,
      color-mix(in srgb, rgba(105, 240, 174, 0.05) var(--gk), rgb(37 99 235 / 0.05)),
      transparent 55%
    ),
    color-mix(in srgb, rgba(8, 12, 20, 0.78) var(--dk), rgb(255 255 255 / 0.78));
  opacity: 0.92;
}

/* En Zengin 1. — para teması (ateş turuncusu yerine) */
.disc__section--rich .disc__podium-card[data-place="1"],
.disc__podium-card--money {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.5) var(--gk), rgb(37 99 235 / 0.5));
  box-shadow:
    0 0 0 1px rgba(251, 191, 36, 0.18),
    0 12px 36px color-mix(in srgb, rgba(16, 185, 129, 0.2) var(--gk), rgb(37 99 235 / 0.2));
  background: color-mix(in srgb, rgba(4, 14, 12, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  opacity: 1;
}

.disc__podium-link {
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 1.05rem;
  color: inherit;
  text-decoration: none;
  min-height: 6.5rem;
}

.disc__podium-link:hover {
  background: rgb(var(--ink) / 0.03);
}

/* İlk 3 kart: isim üstte tam sığsın, puan sağ altta */
.disc__podium:not(.disc__podium--list) .disc__podium-link {
  grid-template-columns: auto auto minmax(0, 1fr);
  align-content: space-between;
  row-gap: 0.7rem;
  min-height: 8.5rem;
}

.disc__podium:not(.disc__podium--list) .disc__podium-score {
  grid-column: 1 / -1;
  align-items: flex-end;
  justify-self: end;
}

.disc__section--rich {
  margin-top: 2.15rem;
}

.disc__podium-place {
  font-size: clamp(2.6rem, 5vw, 3.6rem);
  font-weight: 950;
  letter-spacing: -0.06em;
  line-height: 0.9;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.28) var(--tn), rgb(11 18 32 / 0.48));
  font-variant-numeric: tabular-nums;
  min-width: 2.4rem;
}

.disc__podium-card[data-place="1"] .disc__podium-place {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.disc__podium-card[data-place="2"] .disc__podium-place {
  color: color-mix(in oklab, #fdba74 var(--ck), #895200);
}

.disc__podium-card[data-place="3"] .disc__podium-place {
  color: color-mix(in oklab, rgba(253, 186, 116, 0.55) var(--tk), rgb(11 18 32 / 0.75));
}

.disc__podium-card[data-place="4"] .disc__podium-place,
.disc__podium-card[data-place="5"] .disc__podium-place {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.22) var(--tn), rgb(11 18 32 / 0.42));
}

.disc__section--rich .disc__podium-card[data-place="1"] .disc__podium-place,
.disc__podium-card--money .disc__podium-place {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.disc__podium-meta {
  min-width: 0;
}

.disc__badges {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.25rem;
}

.disc__lv {
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.03em;
  background: color-mix(in srgb, rgb(52 211 153 / 0.14) var(--gk), rgb(37 99 235 / 0.14));
  border: 1px solid color-mix(in srgb, rgb(110 231 183 / 0.3) var(--gk), rgb(37 99 235 / 0.3));
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  white-space: nowrap;
}

.disc__badges-more {
  font-size: 0.7rem;
  font-weight: 850;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  white-space: nowrap;
}

.disc__board-how-short {
  display: none;
}

.disc__podium-meta strong {
  display: block;
  font-size: 1.05rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.disc__podium-grade {
  display: inline-block;
  margin-top: 0.2rem;
  color: var(--disc-muted);
  font-size: 0.78rem;
  font-weight: 750;
}

.disc__rich-icons {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem 0.4rem;
  max-width: 100%;
  overflow: hidden;
}

/* İlk 3 sıra tam genişlik (col-12, 1. ile aynı); 4. ve sonrası geniş ekranda 3'lü, orta ekranda 2'li */
.disc__podium.disc__rich-grid {
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 0.75rem;
}

.disc__rich-grid > li {
  grid-column: span 12;
}

@media (min-width: 600px) {
  .disc__rich-grid > li:nth-child(n + 6) {
    grid-column: span 6;
  }
  /* ilk 5: tam satır, genişlik 1. sıraya göre değer oranında (--rich-w) */
  .disc__rich-grid > li:nth-child(-n + 5) {
    width: var(--rich-w, 100%);
    justify-self: start;
  }
}

@media (min-width: 1100px) {
  .disc__rich-grid > li:nth-child(n + 6) {
    grid-column: span 4;
  }
}

/* ilk 5: aynı yükseklik, satırı doldur */
.disc__rich-grid > li:nth-child(-n + 5) .disc__podium-link {
  min-height: 6rem;
  width: 100%;
}

.disc__rich-grid > li {
  transition: width 0.4s ease;
}

.disc__section--rich .disc__podium-score b {
  font-size: clamp(1.35rem, 3vw, 1.8rem);
}

.disc__podium-score {
  text-align: right;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  align-self: center;
  gap: 0.1rem;
}

.disc__podium-score em {
  font-style: normal;
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--disc-muted);
}

.disc__podium-score b {
  font-size: clamp(1.65rem, 3.5vw, 2.15rem);
  font-weight: 950;
  letter-spacing: -0.04em;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.disc__podium-card[data-place="1"] .disc__podium-score b {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.disc__podium-card[data-place="2"] .disc__podium-score b {
  color: color-mix(in oklab, #fb923c var(--ck), #924b00);
}

.disc__podium-card[data-place="3"] .disc__podium-score b {
  color: color-mix(in oklab, rgba(105, 240, 174, 0.85) var(--gk), color-mix(in srgb, var(--gt) 100%, transparent));
}

.disc__section--rich .disc__podium-card[data-place="1"] .disc__podium-score b,
.disc__podium-card--money .disc__podium-score b {
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.disc__section--rich .disc__podium-card[data-place="2"] {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.32) var(--gk), rgb(37 99 235 / 0.32));
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(52, 211, 153, 0.08) var(--gk), rgb(37 99 235 / 0.08)),
    0 8px 22px color-mix(in srgb, rgba(16, 185, 129, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  background:
    radial-gradient(
      110% 95% at 20% 0%,
      color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16)),
      transparent 58%
    ),
    radial-gradient(
      80% 70% at 100% 100%,
      rgba(251, 191, 36, 0.08),
      transparent 50%
    ),
    color-mix(in srgb, rgba(4, 14, 12, 0.9) var(--dk), rgb(255 255 255 / 0.9));
}

.disc__section--rich .disc__podium-card[data-place="2"] .disc__podium-place {
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
}

.disc__section--rich .disc__podium-card[data-place="2"] .disc__podium-score b {
  color: color-mix(in oklab, #34d399 var(--gk), var(--gt));
}

.disc__section--rich .disc__podium-card[data-place="3"] {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.2) var(--gk), rgb(37 99 235 / 0.2));
  box-shadow: none;
  background:
    radial-gradient(
      100% 90% at 30% 0%,
      color-mix(in srgb, rgba(16, 185, 129, 0.08) var(--gk), rgb(37 99 235 / 0.08)),
      transparent 55%
    ),
    color-mix(in srgb, rgba(6, 12, 11, 0.88) var(--dk), rgb(255 255 255 / 0.88));
}

.disc__section--rich .disc__podium-card[data-place="3"] .disc__podium-place {
  color: color-mix(in oklab, rgba(110, 231, 183, 0.45) var(--gk), color-mix(in srgb, var(--gt) 65%, transparent));
}

.disc__card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.3) var(--gk), rgb(37 99 235 / 0.3));
}

.disc__card--live {
  border-color: rgba(52, 211, 153, 0.4);
}

.disc__card-head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  margin-top: 0.35rem;
}

.disc__card-who strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 850;
}

.disc__plats {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.2rem;
  color: var(--disc-faint);
  font-size: 0.74rem;
  font-weight: 650;
}

.disc__now {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  color: var(--disc-accent-soft);
  font-size: 0.82rem;
  font-weight: 750;
}

.disc__thumbs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 0.35rem;
}

.disc__thumbs img {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: 0.4rem;
  border: 1px solid rgb(var(--ink) / 0.08);
}

.disc__card-actions {
  margin-top: auto;
  padding-top: 0.15rem;
}

.disc__card--hidden {
  opacity: 0.72;
  border-style: dashed;
}

.disc__card--featured {
  border-color: rgba(251, 191, 36, 0.4);
}

.disc__flags {
  position: relative;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}

.disc__flag {
  display: inline-flex;
  padding: 0.12rem 0.45rem;
  border-radius: 999px;
  font-size: 0.64rem;
  font-weight: 850;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
}

.disc__flag--feat {
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  border-color: rgba(251, 191, 36, 0.4);
  background: rgba(251, 191, 36, 0.12);
}

.disc__flag--week {
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.disc__flag--hide {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  border-color: rgba(148, 163, 184, 0.35);
  background: rgba(148, 163, 184, 0.1);
}

.disc__flag--report {
  color: color-mix(in oklab, #fda4af var(--ck), #983e4e);
  border-color: rgba(251, 113, 133, 0.4);
  background: rgba(251, 113, 133, 0.12);
}

.disc__mod {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.35rem;
  padding-top: 0.55rem;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}

.disc__mod-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  min-height: 1.7rem;
  padding: 0.2rem 0.5rem;
  border-radius: 0.55rem;
  border: 1px solid rgba(148, 163, 184, 0.22);
  background: color-mix(in srgb, rgba(8, 12, 20, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  color: var(--disc-muted);
  font: inherit;
  font-size: 0.68rem;
  font-weight: 750;
  cursor: pointer;
}

.disc__mod-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.disc__mod-btn--pin {
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
  border-color: rgba(251, 191, 36, 0.3);
}

.disc__pins {
  display: grid;
  gap: 0.75rem;
}

@media (min-width: 720px) {
  .disc__pins {
    grid-template-columns: 1fr 1fr;
  }
}

.disc__pin {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.85rem;
  padding: 1.35rem 1.1rem 1rem;
  border-radius: 1.1rem;
  border: 1px solid var(--disc-line);
  background: var(--disc-card);
  backdrop-filter: blur(8px);
}

.disc__pin--featured {
  border-color: rgba(251, 191, 36, 0.35);
  background:
    radial-gradient(120% 80% at 0% 0%, rgba(251, 191, 36, 0.12), transparent 55%),
    var(--disc-card);
}

.disc__pin--week {
  border-color: color-mix(in srgb, rgba(52, 211, 153, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background:
    radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, rgba(52, 211, 153, 0.12) var(--gk), rgb(37 99 235 / 0.12)), transparent 55%),
    var(--disc-card);
}

.disc__pin-tag {
  position: absolute;
  top: 0.55rem;
  right: 0.65rem;
  font-size: 0.64rem;
  font-weight: 850;
  letter-spacing: 0.02em;
  color: var(--disc-muted);
}

.disc__pin--featured .disc__pin-tag {
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
}

.disc__pin--week .disc__pin-tag {
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}

.disc__pin strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 850;
}

.disc__pin p {
  margin: 0.2rem 0 0;
  color: var(--disc-muted);
  font-size: 0.78rem;
  font-weight: 650;
}

.disc__av {
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.14);
  flex-shrink: 0;
}

.disc__av--xs {
  width: 1.35rem;
  height: 1.35rem;
  font-size: 0.62rem;
}

.disc__av--sm {
  width: 1.75rem;
  height: 1.75rem;
  font-size: 0.7rem;
}

.disc__av--lg {
  width: 2.9rem;
  height: 2.9rem;
}

.disc__av--xl {
  width: 3.15rem;
  height: 3.15rem;
}

.disc__av--fb {
  display: inline-grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: var(--disc-accent-soft);
  font-weight: 850;
  text-transform: uppercase;
}

.disc__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  width: 100%;
  min-height: 2.4rem;
  padding: 0.45rem 0.75rem;
  border-radius: 0.8rem;
  border: 1px solid rgba(148, 163, 184, 0.25);
  background: color-mix(in srgb, rgba(15, 23, 42, 0.65) var(--dk), rgb(255 255 255 / 0.65));
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 780;
  text-decoration: none;
  box-sizing: border-box;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.disc__btn:hover:not(:disabled) {
  border-color: rgba(148, 163, 184, 0.4);
}

.disc__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.disc__btn--sm {
  width: auto;
  min-width: 6.5rem;
  min-height: 2.1rem;
  font-size: 0.78rem;
}

.disc__btn--ok {
  border-color: rgba(52, 211, 153, 0.45);
  background: rgba(52, 211, 153, 0.14);
  color: var(--disc-accent-soft);
}

.disc__btn--ok:hover:not(:disabled) {
  background: rgba(52, 211, 153, 0.22);
}

.disc__btn--friends {
  border-color: rgba(96, 165, 250, 0.4);
  background: rgba(59, 130, 246, 0.14);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.disc__req-row {
  display: grid;
  gap: 0.65rem;
}

.disc__req {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.9rem 1rem;
  border-radius: 1.05rem;
  border: 1px solid rgba(251, 191, 36, 0.3);
  background: rgba(251, 191, 36, 0.07);
}

.disc__req-meta {
  flex: 1 1 10rem;
  min-width: 0;
}

.disc__req-meta strong {
  display: block;
  font-weight: 850;
}

.disc__req-meta span {
  color: var(--disc-muted);
  font-size: 0.8rem;
}

.disc__req-actions {
  display: flex;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.disc__empty-card {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.4rem;
  padding: 2rem 1.25rem;
  border-radius: 1.15rem;
  border: 1px dashed var(--disc-line);
  background: rgb(var(--ink) / 0.02);
  color: var(--disc-faint);
}

.disc__empty-card .v-icon {
  color: var(--disc-accent);
  opacity: 0.75;
  margin-bottom: 0.25rem;
}

.disc__empty-card strong {
  color: var(--disc-ink);
  font-size: 1rem;
  font-weight: 850;
}

.disc__empty-card span {
  font-size: 0.86rem;
  max-width: 18rem;
  line-height: 1.45;
}

@media (max-width: 640px) {
  .disc__title-main {
    font-size: 2.55rem;
  }

  .disc__feed-banner {
    min-height: 11rem;
  }
}

/* Mobil: sıralama başlığı tek satır, seviye çipi gizli (rozetlere yer kalsın) */
@media (max-width: 640px) {
  #disc-board {
    font-size: 1.08rem;
    white-space: nowrap;
  }
  .disc__board-how {
    flex: 0 0 auto;
    padding: 0.28rem 0.6rem;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, rgb(105 240 174 / 0.3) var(--gk), rgb(37 99 235 / 0.3));
    background: color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08));
    font-size: 0.7rem;
    white-space: nowrap;
  }
  .disc__board-how-full,
  .disc__lv {
    display: none;
  }
  .disc__board-how-short {
    display: inline;
  }
}

/* Dar telefon (360px ve altı): rozetler puana binmesin, başlık taşmasın */
@media (max-width: 375px) {
  #disc-board {
    font-size: 1rem;
  }
  .disc__board-how {
    padding: 0.26rem 0.45rem;
    font-size: 0.64rem;
  }
  .disc__podium--list .disc__podium-link {
    gap: 0.45rem;
    padding-inline: 0.65rem;
  }
  .disc__podium--list .disc__podium-place {
    min-width: 1.7rem;
    font-size: 1.5rem;
  }
  .disc__podium--list .disc__podium-score b {
    font-size: 1.25rem;
  }
  .disc__podium--list .disc__badges {
    gap: 0.1rem;
  }
}
</style>
