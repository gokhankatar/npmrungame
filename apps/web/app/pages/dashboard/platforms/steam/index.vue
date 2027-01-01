<script setup lang="ts">
import { shareUrl } from "~/utils/site/siteSeo";
import { toPng } from "html-to-image";
import * as Sentry from "@sentry/nuxt";
import PlatformConnectHero from "~/components/platforms/PlatformConnectHero.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import PanelPlayerTradingCard from "~/components/panel/PanelPlayerTradingCard.vue";
import SteamGameSkeleton from "~/components/panel/SteamGameSkeleton.vue";
import SteamInsightsPanel from "~/components/panel/SteamInsightsPanel.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { useSteamHub } from "~/composables/platforms/useSteamHub";
import {
  clearPortraitCoverFit,
  syncPortraitCoverFit,
} from "~/utils/games/portraitCoverFit";
import {
  advanceSteamPortraitCover,
  enrichSteamCoversFromStore,
  steamPortraitSrc,
} from "~/utils/platforms/steamCover";
import {
  calendarYearBounds,
  steamYearTouch,
} from "~/utils/platforms/platformYearTouch";
import { scorePsnYear } from "~/utils/platforms/psnYearScore";
import { STEAM_LINK_FROM_HUB, startSteamOpenIdLink } from "~/utils/platforms/steamOpenId";
import { persistPlayerCardScore } from "~/utils/ranking/playerCardScore";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx, locale } = useAppLocale();
const { user } = useUserProfile();
const { $db } = useNuxtApp();
useSeoMeta({
  title: () => `${tx("panel.steam.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

type SteamGame = {
  appId: number;
  name: string;
  playtimeForeverMin: number;
  playtime2WeeksMin: number;
  lastPlayed?: number;
  iconUrl: string | null;
  capsuleUrl: string;
  headerUrl: string;
};

type WishlistItem = {
  appId: number;
  name: string;
  priority: number;
  added: number;
  headerUrl: string;
  reviewScore: number | null;
  discountPct: number;
};

const steamHub = useSteamHub();

const steamId = computed(() => String(user.value?.steamId || "").trim());
const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));

const tab = ref<"library" | "recent" | "insights">(
  "insights"
);
const loading = ref(false);
const errorMsg = ref("");
const search = ref("");
const sortBy = ref<"playtime" | "name" | "recent" | "completion">("recent");
const sortMenuOpen = ref(false);
const sortRoot = ref<HTMLElement | null>(null);
const filterPlatinum = ref(false);
const filterUnderOneHour = ref(false);
/** v2: varsayılan liste görünümüne geçildi — eski "grid" kayıtları bir kez sıfırlansın */
const LIBRARY_VIEW_KEY = "npmrungame.steam.libraryView.v2";
const libraryView = ref<"grid" | "list">("list");

function clearAllListCoverFits() {
  document
    .querySelectorAll<HTMLImageElement>(
      ".steam-card--list .steam-card__img:not(.steam-card__img--bleed)"
    )
    .forEach((img) => clearPortraitCoverFit(img, steamCardCoverFit));
}

function resyncGridCoverFits() {
  document
    .querySelectorAll<HTMLImageElement>(
      ".steam-card:not(.steam-card--list) .steam-card__img:not(.steam-card__img--bleed)"
    )
    .forEach((img) => {
      if (img.complete && img.naturalWidth) {
        syncPortraitCoverFit(img, steamCardCoverFit);
      }
    });
}

watch(libraryView, (v) => {
  try {
    localStorage.setItem(LIBRARY_VIEW_KEY, v);
  } catch {
    /* ignore */
  }
  nextTick(() => {
    if (v === "list") clearAllListCoverFits();
    else resyncGridCoverFits();
  });
});

function onDocClick(e: MouseEvent) {
  if (!sortMenuOpen.value || !sortRoot.value) return;
  if (!sortRoot.value.contains(e.target as Node)) sortMenuOpen.value = false;
}

onMounted(() => {
  document.addEventListener("click", onDocClick);
  try {
    const v = localStorage.getItem(LIBRARY_VIEW_KEY);
    if (v === "grid" || v === "list") libraryView.value = v;
  } catch {
    /* ignore */
  }
});
onBeforeUnmount(() => document.removeEventListener("click", onDocClick));

const sortOptions = computed(() => [
  { value: "completion" as const, label: tx("panel.steam.sortCompletion"), icon: "mdi-trophy-outline" },
  { value: "playtime" as const, label: tx("panel.steam.sortPlaytime"), icon: "mdi-clock-outline" },
  { value: "name" as const, label: tx("panel.steam.sortName"), icon: "mdi-sort-alphabetical-ascending" },
  { value: "recent" as const, label: tx("panel.steam.sortRecent"), icon: "mdi-history" },
]);

const sortLabel = computed(
  () => sortOptions.value.find((o) => o.value === sortBy.value)?.label || ""
);

function pickSort(value: typeof sortBy.value) {
  sortBy.value = value;
  sortMenuOpen.value = false;
}

function togglePlatinumFilter() {
  filterPlatinum.value = !filterPlatinum.value;
  if (filterPlatinum.value) filterUnderOneHour.value = false;
}

function toggleUnderOneHourFilter() {
  filterUnderOneHour.value = !filterUnderOneHour.value;
  if (filterUnderOneHour.value) filterPlatinum.value = false;
}

const summary = ref<{
  personaname?: string;
  avatarfull?: string;
  avatarmedium?: string;
  gameextrainfo?: string;
  personastate?: number;
  gameid?: string;
  profileurl?: string;
} | null>(null);

const steamProfileUrl = computed(() => {
  const fromApi = String(summary.value?.profileurl || "").trim();
  if (fromApi) return fromApi;
  if (steamLinked.value) {
    return `https://steamcommunity.com/profiles/${steamId.value}`;
  }
  return "";
});

const library = ref<SteamGame[]>([]);
const gameCount = ref(0);
const totalPlaytimeMin = ref(0);
const recent = ref<SteamGame[]>([]);
const wishlist = ref<WishlistItem[]>([]);
const wishlistMsg = ref("");

type AchProgress = {
  unlocked: number;
  total: number;
  completionPct: number;
  isComplete: boolean;
  status: "ready" | "none";
};

/** appId → başarım özeti (arka plan taraması) */
const progressByApp = ref<Record<number, AchProgress>>({});
const progressScanning = ref(false);
let progressGen = 0;

const MIN_PLAY_MINUTES = 60;

function hours(min: number) {
  if (!min) return "0";
  const h = min / 60;
  return h >= 100 ? Math.round(h).toString() : h.toFixed(1);
}

function formatHoursLabel(min: number) {
  if (!min) return tx("panel.steam.neverPlayed");
  return `${hours(min)} ${tx("panel.steam.hours")}`;
}

function formatLastPlayed(ts?: number) {
  if (!ts) return tx("panel.steam.lastPlayedNever");
  return new Date(ts * 1000).toLocaleDateString(
    locale.value === "en" ? "en-GB" : "tr-TR",
    { day: "numeric", month: "short", year: "numeric" }
  );
}

function listCoverSrc(g: SteamGame) {
  return g.headerUrl || steamPortraitSrc(g);
}

const steamCardCoverFit = {
  mediaSelector: ".steam-card__media",
  imgBaseClass: "steam-card__img",
  bleedClass: "steam-card__img--bleed",
  fgClass: "steam-card__img--fg",
  mediaWideClass: "steam-card__media--wide",
} as const;

function onCoverLoad(e: Event) {
  const el = e.target as HTMLImageElement;
  /* Liste: tek kapak — bleed/fg yok */
  if (el.closest(".steam-card--list")) {
    clearPortraitCoverFit(el, steamCardCoverFit);
    return;
  }
  syncPortraitCoverFit(el, steamCardCoverFit);
}

function onCoverError(e: Event, g: SteamGame) {
  clearPortraitCoverFit(e.target as HTMLImageElement, steamCardCoverFit);
  advanceSteamPortraitCover(e, g);
}

/** 1 saatten az oynananlar listede yok — chip’te sayılır */
const underOneHourCount = computed(
  () => library.value.filter((g) => g.playtimeForeverMin < MIN_PLAY_MINUTES).length
);

const playedLibrary = computed(() =>
  library.value.filter((g) => g.playtimeForeverMin >= MIN_PLAY_MINUTES)
);

function getProgress(appId: number): AchProgress | null {
  return progressByApp.value[appId] || null;
}

function platinumFirst(a: SteamGame, b: SteamGame) {
  const pa = getProgress(a.appId);
  const pb = getProgress(b.appId);
  const ca = pa?.isComplete ? 1 : 0;
  const cb = pb?.isComplete ? 1 : 0;
  if (ca !== cb) return cb - ca;
  const pctA = pa?.status === "ready" ? pa.completionPct : -1;
  const pctB = pb?.status === "ready" ? pb.completionPct : -1;
  if (pctA !== pctB) return pctB - pctA;
  return b.playtimeForeverMin - a.playtimeForeverMin;
}

const underOneHourLibrary = computed(() =>
  library.value.filter((g) => g.playtimeForeverMin < MIN_PLAY_MINUTES)
);

const filteredLibrary = computed(() => {
  const q = search.value.trim().toLowerCase();
  let list = filterUnderOneHour.value
    ? underOneHourLibrary.value
    : playedLibrary.value;
  if (filterPlatinum.value) {
    list = list.filter((g) => getProgress(g.appId)?.isComplete);
  }
  if (q) list = list.filter((g) => g.name.toLowerCase().includes(q));
  const sorted = [...list];
  if (sortBy.value === "name") {
    sorted.sort((a, b) => a.name.localeCompare(b.name, "tr"));
  } else if (sortBy.value === "recent") {
    sorted.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0));
  } else if (sortBy.value === "completion") {
    sorted.sort(platinumFirst);
  } else {
    sorted.sort((a, b) => {
      const ca = getProgress(a.appId)?.isComplete ? 1 : 0;
      const cb = getProgress(b.appId)?.isComplete ? 1 : 0;
      if (ca !== cb) return cb - ca;
      return b.playtimeForeverMin - a.playtimeForeverMin;
    });
  }
  return sorted;
});

/** Son 2 hafta boşken: en çok oynadığın, bir süredir açmadığın oyunlar (geri dönüş önerisi) */
const comebacks = computed(() =>
  [...library.value]
    .filter((g) => g.playtimeForeverMin >= 60)
    .sort((a, b) => b.playtimeForeverMin - a.playtimeForeverMin)
    .slice(0, 4)
);
const comebackHero = computed(() => (comebacks.value[0] ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${comebacks.value[0].appId}/library_hero.jpg` : ""));
const Lr = (t: string, e: string) => (locale.value === "en" ? e : t);
const recentVisible = computed(() =>
  recent.value.filter((g) => g.playtimeForeverMin >= MIN_PLAY_MINUTES)
);

const underOneHourChip = computed(() =>
  tx(
    filterUnderOneHour.value
      ? "panel.steam.underOneHourOn"
      : "panel.steam.underOneHour"
  ).replace("{n}", String(underOneHourCount.value))
);

const platinumCount = computed(
  () =>
    Object.values(progressByApp.value).filter((p) => p.isComplete).length
);

/* Banner sayaçları: veri yüklenince 0'dan sayarak artar */
const bannerGames = useCountUp(computed(() => gameCount.value));
const bannerHoursRaw = useCountUp(
  computed(() => totalPlaytimeMin.value / 60),
  { duration: 1100 }
);
/*
 * Platin sayısı başarım taraması bitince kesinleşir (birkaç saniye).
 * Bu arada 0 görünmesin: son bilinen değeri (localStorage) hemen göster,
 * o da yoksa sayı yerine iskelet göster; tarama bitince gerçek değere kayar.
 */
const PLAT_CACHE_KEY = "npmrungame.steam.platCount.";
const cachedPlat = ref<number | null>(null);
watch(
  steamId,
  (id) => {
    if (!import.meta.client || !id) return;
    const raw = localStorage.getItem(PLAT_CACHE_KEY + id);
    const n = raw == null ? NaN : Number(raw);
    cachedPlat.value = Number.isFinite(n) && n >= 0 ? n : null;
  },
  { immediate: true },
);
watch([platinumCount, progressScanning], ([n, scanning]) => {
  if (!import.meta.client || !steamId.value || scanning) return;
  if (!Object.keys(progressByApp.value).length) return;
  localStorage.setItem(PLAT_CACHE_KEY + steamId.value, String(n));
  cachedPlat.value = n;
});
const platPending = computed(
  () =>
    (progressScanning.value || !Object.keys(progressByApp.value).length) &&
    platinumCount.value < (cachedPlat.value ?? 0),
);
const platTarget = computed(() =>
  platPending.value ? (cachedPlat.value ?? 0) : platinumCount.value,
);
const platUnknown = computed(
  () =>
    cachedPlat.value == null &&
    platinumCount.value === 0 &&
    (progressScanning.value || !Object.keys(progressByApp.value).length),
);
const bannerPlat = useCountUp(platTarget);
const numLocale = computed(() => (locale.value === "en" ? "en-US" : "tr-TR"));
const fmtInt = (n: number) =>
  Math.round(n).toLocaleString(numLocale.value);
const bannerHoursText = computed(() => {
  const h = bannerHoursRaw.value;
  if (!h) return "0";
  return h >= 100
    ? fmtInt(h)
    : h.toLocaleString(numLocale.value, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      });
});

const platinumChip = computed(() =>
  tx(
    filterPlatinum.value
      ? "panel.steam.platinumChipOn"
      : "panel.steam.platinumChip"
  ).replace("{n}", String(platinumCount.value))
);

/** Banner arka planı: şu an oynanan veya en çok oynanan oyun kapakı */
const bannerBg = computed(() => {
  const playingId = String(summary.value?.gameid || "").trim();
  if (playingId) {
    const hit = library.value.find((g) => String(g.appId) === playingId);
    if (hit?.headerUrl) return hit.headerUrl;
    return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${playingId}/header.jpg`;
  }
  const top =
    playedLibrary.value[0] ||
    [...library.value].sort(
      (a, b) => b.playtimeForeverMin - a.playtimeForeverMin
    )[0];
  return top?.headerUrl || "";
});

/** Banner için oyun adı: şu an oynanan, yoksa en son oynanan */
const bannerGameName = computed(() => {
  const playing = String(summary.value?.gameextrainfo || "").trim();
  if (playing) return playing;
  const last = [...library.value]
    .filter((g) => (g.lastPlayed || 0) > 0)
    .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))[0];
  return last?.name || playedLibrary.value[0]?.name || "";
});
const bannerGameImg = computed(() => {
  const n = bannerGameName.value;
  return library.value.find((g) => g.name === n)?.headerUrl || bannerBg.value || null;
});

const bannerPlaying = computed(() =>
  String(summary.value?.gameextrainfo || "").trim()
);

/** Başarım özetleri: toplu uç, 120'lik gruplar (eskiden oyun başına istek) */
async function scanAchievementProgress(games: SteamGame[]) {
  const gen = ++progressGen;
  progressByApp.value = {};
  progressScanning.value = true;
  const queue = [...games].sort(
    (a, b) => b.playtimeForeverMin - a.playtimeForeverMin
  );
  const CHUNK = 120;
  type Summary = {
    unlocked: number;
    total: number;
    completionPct: number;
    isComplete: boolean;
  } | null;
  try {
    for (let i = 0; i < queue.length; i += CHUNK) {
      const part = queue.slice(i, i + CHUNK);
      let data: Record<string, Summary> = {};
      try {
        const res = await $fetch<{ data?: Record<string, Summary> }>(
          "/api/steam/achievement-summaries",
          {
            method: "POST",
            body: {
              steamId: steamId.value,
              games: part.map((g) => [g.appId, g.playtimeForeverMin]),
            },
          }
        );
        data = res?.data || {};
      } catch {
        data = {};
      }
      if (gen !== progressGen) return;
      const rows: Record<number, SteamAchProgressRow> = {};
      for (const g of part) {
        const r = data[String(g.appId)];
        rows[g.appId] =
          r && r.total > 0
            ? { ...r, status: "ready" as const }
            : {
                unlocked: 0,
                total: 0,
                completionPct: 0,
                isComplete: false,
                status: "none" as const,
              };
      }
      progressByApp.value = { ...progressByApp.value, ...rows };
      steamHub.progressByApp.value = { ...steamHub.progressByApp.value, ...rows };
    }
  } finally {
    if (gen === progressGen) {
      progressScanning.value = false;
      steamHub.progressScanning.value = false;
    }
  }
}

type SteamAchProgressRow = {
  unlocked: number;
  total: number;
  completionPct: number;
  isComplete: boolean;
  status: "ready" | "none";
};

async function loadAll() {
  if (!steamLinked.value) return;
  loading.value = true;
  errorMsg.value = "";
  wishlistMsg.value = "";
  progressGen += 1;
  progressScanning.value = false;
  progressByApp.value = {};
  try {
    const sid = steamId.value;
    const [sumRes, ownedRes, recentRes, wishRes] = await Promise.all([
      $fetch<{ success: boolean; data: typeof summary.value }>(
        "/api/steam/player-summary",
        { query: { steamId: sid } }
      ),
      $fetch<{
        success: boolean;
        data: {
          gameCount: number;
          totalPlaytimeMin: number;
          games: SteamGame[];
        };
      }>("/api/steam/owned-games", { query: { steamId: sid } }),
      $fetch<{ success: boolean; data: { games: SteamGame[] } }>(
        "/api/steam/recently-played",
        { query: { steamId: sid } }
      ),
      $fetch<{
        success: boolean;
        data: { count: number; items: WishlistItem[] };
        message?: string;
      }>("/api/steam/wishlist", { query: { steamId: sid } }),
    ]);

    summary.value = sumRes?.data || null;
    library.value = ownedRes?.data?.games || [];
    gameCount.value = ownedRes?.data?.gameCount || library.value.length;
    totalPlaytimeMin.value = ownedRes?.data?.totalPlaytimeMin || 0;
    recent.value = recentRes?.data?.games || [];

    // Yeni oyunlar hash’li store kapağı kullanır — klasik header.jpg 404 oluyor
    await enrichSteamCoversFromStore(library.value);
    await enrichSteamCoversFromStore(recent.value);

    steamHub.library.value = library.value;
    steamHub.gameCount.value = gameCount.value;
    steamHub.totalPlaytimeMin.value = totalPlaytimeMin.value;
    steamHub.libraryLoaded.value = true;
    steamHub.progressByApp.value = {};
    steamHub.progressScanning.value = true;

    const wishItems = (wishRes?.data?.items || []).filter(
      (w) =>
        Number.isFinite(w.appId) &&
        w.appId > 0 &&
        typeof w.name === "string" &&
        w.name.length > 0
    );
    // Bozuk API yanıtı (HTML→char map) tarayıcıyı kilitlemesin
    wishlist.value = wishItems.length > 5000 ? [] : wishItems;
    if (wishItems.length > 5000) {
      wishlistMsg.value = tx("panel.steam.wishlistEmpty");
    } else if (!wishRes?.success) {
      wishlistMsg.value = wishRes?.message || tx("panel.steam.wishlistEmpty");
    }

    const toScan = library.value.filter(
      (g) => g.playtimeForeverMin >= MIN_PLAY_MINUTES
    );
    void scanAchievementProgress(toScan);
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.steam.loadFail");
  } finally {
    loading.value = false;
  }
}

function progressLabel(appId: number) {
  const p = getProgress(appId);
  if (!p || p.status !== "ready" || !p.total) return "";
  if (p.isComplete) return tx("panel.steam.platinum");
  return pctText(p.completionPct);
}

/** Kart gövdesi hep aynı yükseklik — başarım gizli/yoksa yer tutucu */
function cardAchMeta(appId: number): {
  kind: "ready" | "scanning" | "none";
  pct: number;
  label: string;
} {
  const p = getProgress(appId);
  if (p?.status === "ready" && p.total > 0) {
    return {
      kind: "ready",
      pct: p.completionPct,
      label: tx("panel.steam.achProgress")
        .replace("{u}", String(p.unlocked))
        .replace("{t}", String(p.total)),
    };
  }
  if (progressScanning.value && !p) {
    return {
      kind: "scanning",
      pct: 0,
      label: tx("panel.steam.platinumScanning"),
    };
  }
  return {
    kind: "none",
    pct: 0,
    label: tx("panel.steam.achPrivate"),
  };
}

watch(
  steamId,
  (id) => {
    if (/^\d{17}$/.test(id)) loadAll();
  },
  { immediate: true }
);

const route = useRoute();
onMounted(() => {
  const q = String(route.query.tab || "");
  if (q === "insights" || q === "recent" || q === "library") {
    tab.value = q;
  } else if (q === "achievements") {
    // Başarımlar sekmesi kaldırıldı — eski linkler kütüphaneye düşsün
    tab.value = "library";
  }
});

const cardYear = computed(() => new Date().getFullYear());
const yearPlay = computed(() => steamYearTouch(library.value, cardYear.value));
const cardBuilding = ref(false);
const cardScanProgress = ref("");
const cardExportRef = ref<HTMLElement | null>(null);
const cardCoverDataUrl = ref("");
const cardAvatarDataUrl = ref("");
const cardSteamAch = ref({ unlocked: 0, platinums: 0 });

const yearScore = computed(() =>
  scorePsnYear({
    yearHours: yearPlay.value.hoursApprox,
    gamesTouched: yearPlay.value.gamesTouched,
    trophies: {
      bronze: cardSteamAch.value.unlocked,
      silver: 0,
      gold: 0,
      platinum: cardSteamAch.value.platinums,
    },
  })
);

const yearScoreGradeLabel = computed(() => {
  const g = yearScore.value.grade;
  if (g === "S") return tx("panel.psn.cardGradeS");
  if (g === "A") return tx("panel.psn.cardGradeA");
  if (g === "B") return tx("panel.psn.cardGradeB");
  if (g === "C") return tx("panel.psn.cardGradeC");
  return tx("panel.psn.cardGradeD");
});

/** Keşfet sıralaması — kütüphane gelince kart puanını profile yaz (kart indirmeden de) */
watch(
  () =>
    [
      steamLinked.value,
      library.value.length,
      yearScore.value.score,
      yearScore.value.grade,
      cardYear.value,
    ] as const,
  async ([linked, count, score]) => {
    const uid = String(user.value?.uid || "").trim();
    if (!linked || !count || !uid || !$db || !(score > 0)) return;
    await persistPlayerCardScore($db as any, uid, {
      score: yearScore.value.score,
      grade: yearScore.value.grade,
      year: cardYear.value,
      source: "steam",
    });
  }
);

const cardPersona = computed(
  () => summary.value?.personaname || tx("panel.steam.title")
);

const cardLifetimeHours = computed(() =>
  Math.round((totalPlaytimeMin.value || 0) / 60)
);

const cardLifetimePlatinums = computed(() => platinumCount.value || 0);

const cardTradingStats = computed(() => [
  {
    code: "HRS",
    value: cardLifetimeHours.value,
    hint: tx("panel.steam.cardStatHours"),
  },
  {
    code: "YRH",
    value: yearPlay.value.hoursApprox,
    hint: tx("panel.steam.cardStatYearHours"),
  },
  {
    code: "ACH",
    value: cardSteamAch.value.unlocked,
    hint: tx("panel.steam.cardStatAch"),
  },
  {
    code: "PLT",
    value: Math.max(
      cardSteamAch.value.platinums,
      cardLifetimePlatinums.value
    ),
    hint: tx("panel.steam.cardStatPlat"),
  },
  {
    code: "GMS",
    value: yearPlay.value.gamesTouched,
    hint: tx("panel.steam.cardStatGames"),
  },
  {
    code: "LIB",
    value: gameCount.value,
    hint: tx("panel.steam.cardStatLib"),
  },
]);

async function remoteToDataUrl(url: string) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (u.startsWith("data:") || u.startsWith("/media/")) return u;
  const proxy = `/api/img-proxy?url=${encodeURIComponent(u)}`;
  try {
    const res = await fetch(proxy);
    if (!res.ok) return "";
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}

function waitImg(el: HTMLImageElement | null) {
  if (!el) return Promise.resolve();
  if (el.complete && el.naturalWidth) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const done = () => resolve();
    el.addEventListener("load", done, { once: true });
    el.addEventListener("error", done, { once: true });
    setTimeout(done, 2500);
  });
}

async function scanSteamYearAchievementsForCard() {
  cardSteamAch.value = { unlocked: 0, platinums: 0 };
  const { startSec, endSec } = calendarYearBounds(cardYear.value);
  const candidates = [...library.value]
    .filter((g) => {
      const lp = Number(g.lastPlayed || 0);
      if (lp >= startSec && lp < endSec) return true;
      return Number(g.playtime2WeeksMin || 0) > 0;
    })
    .sort(
      (a, b) =>
        Number(b.playtimeForeverMin || 0) - Number(a.playtimeForeverMin || 0)
    )
    .slice(0, 28);

  if (!candidates.length) return;

  let unlocked = 0;
  let platinums = 0;
  let done = 0;
  const total = candidates.length;
  const queue = [...candidates];
  const concurrency = 3;

  async function worker() {
    while (queue.length) {
      const g = queue.shift();
      if (!g) return;
      try {
        const res = await $fetch<{
          success: boolean;
          data?: {
            unlocked?: number;
            unlockedThisYear?: number;
            isComplete?: boolean;
            lastUnlockThisYear?: number;
          } | null;
        }>("/api/steam/player-achievements", {
          query: {
            steamId: steamId.value,
            appId: g.appId,
            summary: "1",
            year: cardYear.value,
          },
        });
        if (res?.success && res.data) {
          // Kartta toplam başarım: ömür boyu unlocked (yoksa bu yıl)
          unlocked += Number(
            res.data.unlocked ?? res.data.unlockedThisYear ?? 0
          );
          if (res.data.isComplete) {
            platinums += 1;
          }
        }
      } catch {
        /* ignore */
      } finally {
        done += 1;
        cardScanProgress.value = `${done}/${total}`;
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, total) }, () => worker())
  );
  cardSteamAch.value = { unlocked, platinums };
}

type PlayerCardShareMode = "download" | "x" | "whatsapp" | "instagram";

function steamCardFileName() {
  const slug = String(cardPersona.value || "player")
    .replace(/[^\w\-]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `npmrungame-steam-${cardYear.value}-${slug || "player"}.png`;
}

function downloadPlayerCardPng(dataUrl: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = steamCardFileName();
  a.click();
}

async function deliverPlayerCard(
  dataUrl: string,
  mode: PlayerCardShareMode
) {
  const shareText = tx("panel.steam.cardShareText").replace(
    "{y}",
    String(cardYear.value)
  );
  const site = shareUrl("https://www.npmrungame.com");

  if (mode === "download") {
    downloadPlayerCardPng(dataUrl);
    return;
  }

  try {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], steamCardFileName(), { type: "image/png" });
    const canFiles =
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] });
    if (
      canFiles &&
      (mode === "whatsapp" || mode === "instagram") &&
      typeof navigator.share === "function"
    ) {
      await navigator.share({
        files: [file],
        text: shareText,
        title: "npmrungame",
      });
      return;
    }
  } catch {
    /* fall through */
  }

  downloadPlayerCardPng(dataUrl);

  if (mode === "x") {
    const q = new URLSearchParams({ text: shareText, url: site });
    window.open(
      `https://twitter.com/intent/tweet?${q.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
    return;
  }
  if (mode === "whatsapp") {
    const q = new URLSearchParams({ text: `${shareText}\n${site}` });
    window.open(`https://wa.me/?${q.toString()}`, "_blank", "noopener,noreferrer");
    return;
  }
  if (mode === "instagram") {
    window.open("https://www.instagram.com/", "_blank", "noopener,noreferrer");
  }
}

async function buildPlayerCard(mode: PlayerCardShareMode = "download") {
  if (cardBuilding.value || !steamLinked.value) return;
  cardBuilding.value = true;
  cardScanProgress.value = "";
  cardCoverDataUrl.value = "";
  cardAvatarDataUrl.value = "";
  cardSteamAch.value = { unlocked: 0, platinums: 0 };
  try {
    if (!library.value.length) await loadAll();
    await scanSteamYearAchievementsForCard();
    cardScanProgress.value = tx("panel.steam.cardBuilding");
    const avatarCandidates = [
      String(summary.value?.avatarfull || ""),
      String(summary.value?.avatarmedium || ""),
    ].filter(Boolean);
    const [cover, ...avatars] = await Promise.all([
      remoteToDataUrl(bannerBg.value),
      ...avatarCandidates.map((u) => remoteToDataUrl(u)),
    ]);
    cardCoverDataUrl.value = cover;
    cardAvatarDataUrl.value = avatars.find((u) => !!u) || cover || "";
    await nextTick();
    const root = cardExportRef.value;
    if (!root) return;
    await Promise.all(
      Array.from(root.querySelectorAll("img")).map((img) => waitImg(img))
    );
    await new Promise((r) => setTimeout(r, 60));
    const exportH = Math.max(760, Math.ceil(root.getBoundingClientRect().height));
    const dataUrl = await toPng(root, {
      cacheBust: true,
      pixelRatio: 2,
      width: 540,
      height: exportH,
      backgroundColor: "#071018",
      style: { transform: "none", left: "0", top: "0" },
      skipFonts: true,
      filter: (node) => {
        if (!(node instanceof HTMLElement)) return true;
        return node.tagName !== "LINK";
      },
    });
    const uid = String(user.value?.uid || "").trim();
    if (uid && $db) {
      await persistPlayerCardScore($db as any, uid, {
        score: yearScore.value.score,
        grade: yearScore.value.grade,
        year: cardYear.value,
        source: "steam",
      });
    }
    await deliverPlayerCard(dataUrl, mode);
  } catch (e) {
    console.warn("[steam] player card failed", e);
    Sentry.captureException(e, { tags: { feature: "steam-player-card" } });
  } finally {
    cardBuilding.value = false;
    cardScanProgress.value = "";
    cardCoverDataUrl.value = "";
    cardAvatarDataUrl.value = "";
  }
}
</script>

<template>
  <div
    class="steam-hub"
    :class="{
      'steam-hub--shelf':
        tab === 'library' || tab === 'recent',
    }"
  >
    <header class="steam-hub__head" :class="{ 'steam-hub__head--over': steamLinked && (summary || gameCount) }">
      <h1 v-if="!steamLinked || summary || gameCount" class="sr-only">{{ tx("panel.steam.title") }}</h1>
      <div v-else>
        <PanelPageTitle :text="tx('panel.steam.title')" />
      </div>
      <div v-if="steamLinked" class="steam-hub__actions">
        <button
          type="button"
          class="steam-btn"
          :disabled="loading || cardBuilding"
          :title="tx('panel.steam.refresh')"
          @click="loadAll"
        >
          <v-icon icon="mdi-refresh" size="18" :class="{ 'steam-spin': loading }" />
          <span class="steam-btn__txt">{{ tx("panel.steam.refresh") }}</span>
        </button>
      </div>
    </header>

    <PlatformConnectHero
      v-if="!steamLinked"
      platform="steam"
      :title="tx('panel.steam.connectTitle')"
      :description="tx('panel.steam.connectBody')"
      :cta-text="tx('panel.steam.connectCta')"
      @cta="startSteamOpenIdLink(STEAM_LINK_FROM_HUB)"
    />

    <template v-else>
      <section
        v-if="summary || gameCount"
        class="steam-banner steam-banner--art k-dark"
      >
        <PlatformHeroArt
          :game="bannerGameName"
          :fallback="bannerGameImg"
          tint="#66c0f4"
          logo="mdi-steam"
          fade
        />
        <div class="steam-banner__inner">
          <div class="steam-banner__profile">
            <img
              v-if="summary?.avatarfull"
              :src="summary.avatarfull"
              alt=""
              class="steam-banner__av"
              width="88"
              height="88"
            />
            <div class="steam-banner__meta">
              <span class="steam-banner__brand">
                <v-icon icon="mdi-steam" size="18" />
                Steam
              </span>
              <h2 class="steam-banner__name">
                {{ summary?.personaname || "Steam" }}
              </h2>
              <p v-if="bannerPlaying" class="steam-banner__playing">
                <span class="steam-banner__live" />
                {{ tx("panel.steam.playingNow") }}: {{ bannerPlaying }}
              </p>
              <a
                v-if="steamProfileUrl"
                class="steam-banner__profile-link"
                :href="steamProfileUrl"
                target="_blank"
                rel="noopener noreferrer"
              >
                <v-icon icon="mdi-open-in-new" size="16" />
                {{ tx("panel.steam.profileLink") }}
              </a>
            </div>
          </div>
          <div class="steam-banner__stats">
            <div class="steam-banner__stat">
              <span class="steam-banner__stat-n">{{ fmtInt(bannerGames) }}</span>
              <span class="steam-banner__stat-l">{{ tx("panel.steam.games") }}</span>
            </div>
            <div class="steam-banner__stat">
              <span class="steam-banner__stat-n">{{ bannerHoursText }}</span>
              <span class="steam-banner__stat-l">{{ tx("panel.steam.hours") }}</span>
            </div>
            <div class="steam-banner__stat steam-banner__stat--plat">
              <v-icon icon="mdi-trophy" size="16" class="steam-banner__stat-ico" />
              <span
                v-if="platUnknown"
                class="steam-banner__stat-n steam-banner__stat-skel"
                :aria-label="tt('Yükleniyor')"
              />
              <span v-else class="steam-banner__stat-n">{{ fmtInt(bannerPlat) }}</span>
              <span class="steam-banner__stat-l">{{ tx("panel.steam.platinum") }}</span>
            </div>
          </div>
        </div>
      </section>

      <p v-if="errorMsg" class="steam-msg steam-msg--err">{{ errorMsg }}</p>
      <p class="steam-privacy-hint">
        {{ tx("panel.steam.privacyGuideHint") }}
        <NuxtLink to="/rehber/steam-gizlilik">{{ tx("panel.steam.privacyGuide") }} →</NuxtLink>
      </p>
      <div class="steam-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="steam-tab"
          :class="{ 'steam-tab--on': tab === 'insights' }"
          :aria-selected="tab === 'insights'"
          @click="tab = 'insights'"
        >
          {{ tx("panel.steam.insights") }}
        </button>
        <button
          type="button"
          role="tab"
          class="steam-tab"
          :class="{ 'steam-tab--on': tab === 'library' }"
          :aria-selected="tab === 'library'"
          @click="tab = 'library'"
        >
          {{ tx("panel.steam.library") }}
          <span class="steam-tab__count">{{ playedLibrary.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="steam-tab"
          :class="{ 'steam-tab--on': tab === 'recent' }"
          :aria-selected="tab === 'recent'"
          @click="tab = 'recent'"
        >
          {{ tx("panel.steam.recent") }}
          <span class="steam-tab__count">{{ recentVisible.length }}</span>
        </button>
      </div>

      <div
        v-if="loading && tab !== 'insights'"
        class="steam-pane steam-skel"
      >
        <div class="steam-skel__toolbar" aria-hidden="true">
          <span class="steam-skel__search" />
          <span class="steam-skel__sort" />
          <span class="steam-skel__chip" />
        </div>
        <SteamGameSkeleton :count="8" />
      </div>

      <SteamInsightsPanel
        v-else-if="tab === 'insights'"
        :games="library"
        :platinum-count="platinumCount"
        :wishlist="wishlist"
        :ready="!loading"
        :progress-by-app="progressByApp"
        :progress-scanning="progressScanning"
        @open-tab="(t) => (tab = t)"
      />

      <div
        v-else-if="tab === 'library'"
        class="steam-pane"
      >
        <div class="steam-toolbar">
          <input
            v-model="search"
            type="search"
            class="steam-search steam-search--compact"
            :placeholder="tx('panel.steam.search')"
          />

          <div ref="sortRoot" class="steam-sort">
            <button
              type="button"
              class="steam-sort__btn"
              :aria-expanded="sortMenuOpen"
              aria-haspopup="listbox"
              @click="sortMenuOpen = !sortMenuOpen"
            >
              <v-icon icon="mdi-sort-variant" size="18" />
              <span class="steam-sort__label">{{ sortLabel }}</span>
              <v-icon
                :icon="sortMenuOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
                size="18"
              />
            </button>
            <ul
              v-if="sortMenuOpen"
              class="steam-sort__menu"
              role="listbox"
            >
              <li v-for="opt in sortOptions" :key="opt.value">
                <button
                  type="button"
                  class="steam-sort__opt"
                  :class="{ 'steam-sort__opt--on': sortBy === opt.value }"
                  role="option"
                  :aria-selected="sortBy === opt.value"
                  @click="pickSort(opt.value)"
                >
                  <v-icon :icon="opt.icon" size="18" />
                  {{ opt.label }}
                  <v-icon
                    v-if="sortBy === opt.value"
                    icon="mdi-check"
                    size="16"
                    class="steam-sort__check"
                  />
                </button>
              </li>
            </ul>
          </div>

          <div class="steam-view" role="group" :aria-label="tx('panel.steam.library')">
            <button
              type="button"
              class="steam-view__btn"
              :class="{ 'steam-view__btn--on': libraryView === 'grid' }"
              :aria-pressed="libraryView === 'grid'"
              :title="tx('panel.steam.viewGrid')"
              @click="libraryView = 'grid'"
            >
              <v-icon icon="mdi-view-grid-outline" size="20" />
            </button>
            <button
              type="button"
              class="steam-view__btn"
              :class="{ 'steam-view__btn--on': libraryView === 'list' }"
              :aria-pressed="libraryView === 'list'"
              :title="tx('panel.steam.viewList')"
              @click="libraryView = 'list'"
            >
              <v-icon icon="mdi-view-list-outline" size="20" />
            </button>
          </div>
        </div>

        <div
          v-if="platinumCount > 0 || progressScanning || underOneHourCount > 0"
          class="steam-filters"
        >
          <button
            v-if="platinumCount > 0 || progressScanning"
            type="button"
            class="steam-chip steam-chip--plat"
            :class="{
              'steam-chip--on': filterPlatinum,
              'steam-chip--scan': progressScanning && !platinumCount,
            }"
            :disabled="progressScanning && !platinumCount"
            :title="platinumChip"
            @click="togglePlatinumFilter"
          >
            <v-progress-circular
              v-if="progressScanning && !platinumCount"
              indeterminate
              size="14"
              width="2"
              color="#69f0ae"
            />
            <v-icon v-else icon="mdi-trophy" size="16" />
            {{
              progressScanning && !platinumCount
                ? tx("panel.steam.platinumScanning")
                : platinumChip
            }}
          </button>
          <button
            v-if="underOneHourCount > 0"
            type="button"
            class="steam-chip steam-chip--low"
            :class="{ 'steam-chip--on': filterUnderOneHour }"
            :title="underOneHourChip"
            @click="toggleUnderOneHourFilter"
          >
            <v-icon icon="mdi-timer-sand" size="16" />
            {{ underOneHourChip }}
          </button>
        </div>

        <ul
          :class="libraryView === 'list' ? 'steam-list' : 'steam-grid'"
        >
          <li v-for="g in filteredLibrary" :key="g.appId">
            <NuxtLink
              :to="`/dashboard/platforms/steam/games/${g.appId}`"
              class="steam-card"
              :class="{
                'steam-card--plat': getProgress(g.appId)?.isComplete,
                'steam-card--list': libraryView === 'list',
              }"
              :aria-label="g.name"
            >
              <div class="steam-card__media">
                <img
                  :src="
                    libraryView === 'list'
                      ? listCoverSrc(g)
                      : steamPortraitSrc(g)
                  "
                  :alt="g.name"
                  class="steam-card__img"
                  loading="lazy"
                  @load="onCoverLoad"
                  @error="onCoverError($event, g)"
                />
                <div class="steam-card__shade" aria-hidden="true" />
                <template v-if="libraryView !== 'list'">
                  <span class="steam-card__hours">
                    <v-icon icon="mdi-clock-outline" size="14" />
                    {{ formatHoursLabel(g.playtimeForeverMin) }}
                  </span>
                  <span
                    v-if="getProgress(g.appId)?.isComplete"
                    class="steam-card__plat"
                  >
                    <v-icon icon="mdi-trophy" size="14" />
                    {{ tx("panel.steam.platinum") }} · {{ pctText(100) }}
                  </span>
                </template>
              </div>
              <div class="steam-card__body">
                <strong class="steam-card__name" :title="g.name">{{
                  g.name
                }}</strong>
                <div v-if="libraryView === 'list'" class="steam-card__facts">
                  <div class="steam-card__fact">
                    <span class="steam-card__fact-l">{{
                      tx("panel.steam.totalPlay")
                    }}</span>
                    <strong class="steam-card__fact-v">
                      <v-icon icon="mdi-clock-outline" size="15" />
                      {{ formatHoursLabel(g.playtimeForeverMin) }}
                    </strong>
                  </div>
                  <div class="steam-card__fact">
                    <span class="steam-card__fact-l">{{
                      tx("panel.steam.completionLabel")
                    }}</span>
                    <strong
                      class="steam-card__fact-v"
                      :class="{
                        'steam-card__fact-v--plat': getProgress(g.appId)
                          ?.isComplete,
                      }"
                    >
                      <v-icon
                        :icon="
                          getProgress(g.appId)?.isComplete
                            ? 'mdi-trophy'
                            : 'mdi-chart-arc'
                        "
                        size="15"
                      />
                      <template v-if="getProgress(g.appId)?.isComplete">
                        {{ tx("panel.steam.platinum") }} · {{ pctText(100) }}
                      </template>
                      <template v-else-if="progressLabel(g.appId)">
                        {{ progressLabel(g.appId) }}
                      </template>
                      <template v-else>
                        {{ cardAchMeta(g.appId).label }}
                      </template>
                    </strong>
                  </div>
                  <div class="steam-card__fact">
                    <span class="steam-card__fact-l">{{
                      tx("panel.steam.lastPlayedLabel")
                    }}</span>
                    <strong class="steam-card__fact-v">
                      <v-icon icon="mdi-calendar-outline" size="15" />
                      {{ formatLastPlayed(g.lastPlayed) }}
                    </strong>
                  </div>
                  <div
                    v-if="g.playtime2WeeksMin > 0"
                    class="steam-card__fact"
                  >
                    <span class="steam-card__fact-l">{{
                      tx("panel.steam.weeksPlay")
                    }}</span>
                    <strong class="steam-card__fact-v">
                      <v-icon icon="mdi-history" size="15" />
                      {{ hours(g.playtime2WeeksMin) }}
                      {{ tx("panel.steam.hours") }}
                    </strong>
                  </div>
                </div>
                <span
                  class="steam-card__bar-wrap"
                  :class="{
                    'steam-card__bar-wrap--muted':
                      cardAchMeta(g.appId).kind !== 'ready',
                  }"
                >
                  <span class="steam-card__bar-track">
                    <span
                      class="steam-card__bar"
                      :style="{
                        width: `${cardAchMeta(g.appId).pct}%`,
                      }"
                    />
                  </span>
                  <span class="steam-card__bar-meta">
                    <em>{{ cardAchMeta(g.appId).label }}</em>
                    <b
                      v-if="
                        cardAchMeta(g.appId).kind === 'ready' &&
                        !getProgress(g.appId)?.isComplete
                      "
                      class="steam-card__bar-pct"
                    >
                      {{ pctText(Math.floor(cardAchMeta(g.appId).pct)) }}
                    </b>
                  </span>
                </span>
                <v-icon
                  v-if="libraryView === 'list'"
                  icon="mdi-chevron-right"
                  size="22"
                  class="steam-card__chev"
                />
              </div>
            </NuxtLink>
          </li>
        </ul>
      </div>

      <div
        v-else-if="tab === 'recent'"
        class="steam-pane"
      >
        <section v-if="!recentVisible.length" class="sre" :style="comebackHero ? { '--hero': `url(${comebackHero})` } : undefined">
          <div class="sre__bg" aria-hidden="true" />
          <div class="sre__head">
            <span class="sre__icon" aria-hidden="true"><v-icon icon="mdi-weather-night" size="30" /><i /><i /><i /></span>
            <div>
              <span class="sre__eyebrow"><v-icon icon="mdi-calendar-clock-outline" size="14" />{{ Lr("Son 14 gün", "Last 14 days") }}</span>
              <h3 class="sre__title">{{ Lr("Son iki haftadır Steam sessiz", "Steam has been quiet for two weeks") }}</h3>
              <p class="sre__desc">{{ tx("panel.steam.recentEmptyBody") }}</p>
            </div>
          </div>

          <template v-if="comebacks.length">
            <p class="sre__lbl"><v-icon icon="mdi-history" size="16" />{{ Lr("Geri dönmeye ne dersin? En çok oynadıkların", "Fancy a comeback? Your most played") }}</p>
            <ul class="sre__games">
              <li v-for="g in comebacks" :key="g.appId">
                <NuxtLink :to="`/dashboard/platforms/steam/games/${g.appId}`" class="sre__game" :aria-label="g.name">
                  <img :src="steamPortraitSrc(g)" alt="" loading="lazy" referrerpolicy="no-referrer" @error="($event.target as HTMLImageElement).src = g.headerUrl" />
                  <span class="sre__shade" />
                  <span class="sre__meta">
                    <strong>{{ g.name }}</strong>
                    <small>{{ formatHoursLabel(g.playtimeForeverMin) }}<template v-if="g.lastPlayed"> · {{ formatLastPlayed(g.lastPlayed) }}</template></small>
                  </span>
                </NuxtLink>
                <a :href="`steam://run/${g.appId}`" class="sre__play" :title="Lr('Steam\'de başlat', 'Launch in Steam')"><v-icon icon="mdi-play" size="16" />{{ Lr("Başlat", "Play") }}</a>
              </li>
            </ul>
          </template>

          <div class="sre__foot">
            <p class="sre__tip"><v-icon icon="mdi-information-outline" size="16" />{{ tx("panel.steam.recentEmptyTip") }}</p>
            <button type="button" class="sre__cta" @click="tab = 'library'"><v-icon icon="mdi-bookshelf" size="18" />{{ tx("panel.steam.recentEmptyCta") }}</button>
          </div>
        </section>
        <ul v-else class="steam-grid">
          <li v-for="g in recentVisible" :key="g.appId">
            <NuxtLink
              :to="`/dashboard/platforms/steam/games/${g.appId}`"
              class="steam-card"
              :aria-label="g.name"
            >
              <div class="steam-card__media">
                <img
                  :src="steamPortraitSrc(g)"
                  :alt="g.name"
                  class="steam-card__img"
                  loading="lazy"
                  @load="onCoverLoad"
                  @error="onCoverError($event, g)"
                />
                <div class="steam-card__shade" aria-hidden="true" />
                <span class="steam-card__hours">
                  <v-icon icon="mdi-clock-outline" size="14" />
                  {{ hours(g.playtime2WeeksMin) }} {{ tx("panel.steam.hours") }}
                  · 2w
                </span>
                <div class="steam-card__body">
                  <strong class="steam-card__name">{{ g.name }}</strong>
                </div>
              </div>
            </NuxtLink>
          </li>
        </ul>
      </div>

    </template>
  </div>
</template>

<style scoped>
.steam-hub {
  display: flex;
  flex-direction: column;
  gap: 1.15rem;
  width: 100%;
  max-width: max(1280px * var(--wide-k, 1), var(--wide-min, 0px));
  margin-inline: auto;
  box-sizing: border-box;
}
.steam-hub__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}
.steam-hub__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  align-items: center;
}
.steam-hub__sub {
  margin: 0.45rem 0 0;
  max-width: 48rem;
  color: var(--panel-muted, #64748b);
  font-size: 0.95rem;
  line-height: 1.45;
}
.steam-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.55rem 0.95rem;
  border-radius: 10px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.1));
  background: var(--panel-card, #e8edf4);
  color: var(--panel-text, #0f172a);
  font-weight: 600;
  font-size: 0.88rem;
  cursor: pointer;
  text-decoration: none;
  box-shadow: none;
}
.steam-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.steam-share-btn {
  position: relative;
  isolation: isolate;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  min-height: 3.05rem;
  padding: 0.45rem 0.85rem 0.45rem 0.5rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.42) var(--gk), rgb(37 99 235 / 0.42));
  border-radius: 1rem;
  background:
    linear-gradient(
      135deg,
      rgba(105, 240, 174, 0.18),
      rgba(79, 195, 247, 0.08) 55%,
      rgba(12, 18, 32, 0.92)
    ),
    color-mix(in srgb, #0a1220 var(--dk), #fff);
  color: color-mix(in oklab, #ecfdf5 var(--tn), #0f172a);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(105, 240, 174, 0.08) var(--gk), rgb(37 99 235 / 0.08)) inset,
    0 12px 28px rgb(0 0 0 / calc(0.28 * var(--sh)));
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
}
.steam-share-btn:hover:not(:disabled) {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.72) var(--gk), rgb(37 99 235 / 0.72));
  transform: translateY(-1px);
  box-shadow:
    0 0 0 1px color-mix(in srgb, rgba(105, 240, 174, 0.14) var(--gk), rgb(37 99 235 / 0.14)) inset,
    0 16px 34px rgb(0 0 0 / calc(0.34 * var(--sh))),
    0 0 28px color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
}
.steam-share-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}
.steam-share-btn__glow {
  position: absolute;
  inset: -40% -20% auto;
  height: 70%;
  background: radial-gradient(
    ellipse at center,
    color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28)),
    transparent 70%
  );
  pointer-events: none;
  z-index: 0;
  animation: steam-share-glow 3.2s ease-in-out infinite;
}
.steam-share-btn__icon {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 0.75rem;
  background: linear-gradient(160deg, color-mix(in srgb, #69f0ae var(--gk), var(--gb)), color-mix(in srgb, #1de9b6 var(--gk), var(--gb)) 55%, color-mix(in srgb, #00bfa5 var(--gk), var(--gb)));
  color: color-mix(in srgb, #04120a var(--gk), #fff);
  box-shadow: 0 6px 16px color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}
.steam-share-btn__copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.05rem;
  min-width: 0;
  text-align: left;
}
.steam-share-btn__copy small {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgba(185, 246, 202, 0.78) var(--tk), rgb(11 18 32 / 0.98));
}
.steam-share-btn__copy strong {
  font-size: 0.86rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.15;
  white-space: nowrap;
}
.steam-share-btn__chev {
  position: relative;
  z-index: 1;
  color: color-mix(in oklab, rgba(185, 246, 202, 0.85) var(--tk), rgb(11 18 32 / 1));
}
.steam-share-menu {
  margin-top: 0.15rem;
  padding: 0.35rem !important;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.18) var(--gk), rgb(37 99 235 / 0.18)) !important;
  border-radius: 0.95rem !important;
  background:
    linear-gradient(180deg, color-mix(in srgb, rgba(105, 240, 174, 0.06) var(--gk), rgb(37 99 235 / 0.06)), transparent 40%),
    color-mix(in srgb, #0b1220 var(--dk), #fff) !important;
  box-shadow: 0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh))) !important;
}
.steam-share-item {
  border-radius: 0.7rem !important;
  min-height: 2.55rem !important;
}
.steam-share-item :deep(.v-list-item-title) {
  font-size: 0.86rem;
  font-weight: 700;
}
.steam-share-ico {
  display: inline-grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  margin-inline-end: 0.55rem;
  border-radius: 0.55rem;
  color: color-mix(in oklab, #ecfdf5 var(--tn), #0f172a);
}
.steam-share-ico--dl {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.18) var(--gk), rgb(37 99 235 / 0.18));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}
.steam-share-ico--x {
  background: rgba(148, 163, 184, 0.18);
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}
.steam-share-ico--wa {
  background: rgba(37, 211, 102, 0.18);
  color: color-mix(in oklab, #25d366 var(--ck), #027433);
}
.steam-share-ico--ig {
  background: rgba(225, 48, 108, 0.18);
  color: color-mix(in oklab, #f77737 var(--ck), #9e3f02);
}
@keyframes steam-share-glow {
  0%,
  100% {
    opacity: 0.55;
    transform: translateY(0);
  }
  50% {
    opacity: 1;
    transform: translateY(4px);
  }
}
.steam-banner {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 24px;
  min-height: 300px;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.18) var(--gk), rgb(37 99 235 / 0.18));
  background: linear-gradient(135deg, color-mix(in srgb, #0a1813 var(--dk), #fff) 0%, color-mix(in srgb, #143028 var(--dk), #fff) 55%, color-mix(in srgb, #07140f var(--dk), #fff) 100%);
  box-shadow:
    0 22px 48px rgb(4 16 12 / calc(0.28 * var(--sh))),
    inset 0 1px 0 rgb(var(--ink) / 0.06);
}
/* Büyük banner: son oynanan oyunun görseli, alt kenarı sayfaya karışır (Xbox'takiyle aynı) */
.steam-banner--art {
  border: 0;
  border-radius: 1.25rem 1.25rem 0 0;
  background: transparent;
  box-shadow: none;
}
.steam-banner--art .steam-banner__inner {
  padding-bottom: 3.2rem;
}
@media (max-width: 640px) {
  .steam-banner--art .steam-banner__inner {
    padding-top: 4.4rem;
  }
}
.steam-hub {
  position: relative;
}
.steam-hub__head--over {
  position: absolute;
  top: 1.4rem;
  left: 1.4rem;
  z-index: 3;
}
.steam-hub__head--over {
  top: 1.1rem;
  left: 1.2rem;
}
/* Banner üstünde yalnızca ikon: yer kaplamasın */
.steam-hub__head--over .steam-btn {
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgb(255 255 255 / 0.16);
  background: rgb(8 12 22 / 0.55);
  color: #f1f5f9;
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
}
.steam-hub__head--over .steam-btn:hover:not(:disabled) {
  background: rgb(8 12 22 / 0.8);
}
.steam-hub__head--over .steam-btn__txt {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.steam-spin {
  animation: steam-spin 0.9s linear infinite;
}
@keyframes steam-spin {
  to {
    transform: rotate(360deg);
  }
}
.steam-banner__bg {
  position: absolute;
  inset: -2%;
  background-size: cover;
  /* Steam header’larda logo/üst kompozisyon genelde üstte; cover kırpınca top’a yasla */
  background-position: center top;
  filter: saturate(1.15) brightness(0.62) contrast(1.05);
  transform: scale(1.01);
  z-index: 0;
}
.steam-banner__veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  background:
    radial-gradient(
      80% 90% at 12% 50%,
      rgba(4, 14, 10, 0.88) 0%,
      rgba(4, 14, 10, 0.35) 55%,
      transparent 78%
    ),
    linear-gradient(
      100deg,
      rgba(4, 14, 10, 0.94) 0%,
      rgba(4, 14, 10, 0.55) 48%,
      rgba(4, 14, 10, 0.28) 100%
    ),
    linear-gradient(180deg, transparent 50%, rgba(2, 8, 6, 0.65) 100%);
}
.steam-banner__inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1.5rem;
  padding: 2.15rem 1.9rem 1.85rem;
  min-height: 300px;
}
.steam-banner__profile {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  min-width: 0;
}
.steam-banner__av {
  width: 120px;
  height: 120px;
  border-radius: 28px;
  object-fit: cover;
  border: 3px solid color-mix(in srgb, rgba(105, 240, 174, 0.65) var(--gk), rgb(37 99 235 / 0.65));
  box-shadow:
    0 12px 32px rgb(0 0 0 / calc(0.5 * var(--sh))),
    0 0 0 6px color-mix(in srgb, rgba(105, 240, 174, 0.08) var(--gk), rgb(37 99 235 / 0.08));
  background: color-mix(in srgb, #0a1612 var(--dk), #fff);
}
.steam-banner__meta {
  min-width: 0;
}
.steam-banner__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-bottom: 0.35rem;
  padding: 0.28rem 0.65rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #9ff5c0 var(--ck), #007343);
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  backdrop-filter: blur(8px);
}
.steam-banner__name {
  margin: 0;
  font-size: clamp(1.65rem, 3vw, 2.35rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  color: color-mix(in oklab, #f3fff8 var(--tn), #0f172a);
  line-height: 1.1;
  text-shadow: 0 2px 20px rgb(0 0 0 / calc(0.55 * var(--sh)));
}
.steam-banner__playing {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0.45rem 0 0;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.92rem;
  font-weight: 700;
}
.steam-banner__live {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #69f0ae;
  box-shadow: 0 0 0 0 rgba(105, 240, 174, 0.7);
  animation: steam-pulse 1.6s ease infinite;
}
@keyframes steam-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(105, 240, 174, 0.55);
  }
  70% {
    box-shadow: 0 0 0 10px rgba(105, 240, 174, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(105, 240, 174, 0);
  }
}
.steam-banner__profile-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.65rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #9ff5c0 var(--ck), #007343);
  font-size: 0.82rem;
  font-weight: 700;
  text-decoration: none;
  width: fit-content;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.steam-banner__profile-link:hover {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.22) var(--gk), rgb(37 99 235 / 0.22));
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.55) var(--gk), rgb(37 99 235 / 0.55));
}
.steam-banner__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
}
.steam-banner__stat {
  position: relative;
  min-width: 7rem;
  padding: 1rem 1.2rem 0.9rem;
  border-radius: 16px;
  background: rgb(var(--shade) / calc(0.48 * var(--sh)));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.22) var(--gk), rgb(37 99 235 / 0.22));
  backdrop-filter: blur(14px);
  text-align: center;
  box-shadow: inset 0 1px 0 rgb(var(--ink) / 0.05);
}
.steam-banner__stat-skel {
  width: 1.6rem;
  height: 1.7rem;
  margin: 0 auto;
  border-radius: 0.45rem;
  background: linear-gradient(
    90deg,
    rgba(245, 215, 110, 0.12) 0%,
    rgba(245, 215, 110, 0.32) 50%,
    rgba(245, 215, 110, 0.12) 100%
  );
  background-size: 200% 100%;
  animation: steam-stat-skel 1.2s ease-in-out infinite;
}
@keyframes steam-stat-skel {
  0% {
    background-position: 200% 0;
  }
  100% {
    background-position: -200% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .steam-banner__stat-skel {
    animation: none;
  }
}
.steam-banner__stat-n {
  display: block;
  font-variant-numeric: tabular-nums;
  font-size: 1.7rem;
  font-weight: 800;
  color: color-mix(in oklab, #9ff5c0 var(--ck), #007343);
  line-height: 1.05;
  letter-spacing: -0.02em;
}
.steam-banner__stat-l {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgba(210, 255, 230, 0.58) var(--tk), rgb(11 18 32 / 0.78));
}
.steam-banner__stat-ico {
  position: absolute;
  top: 0.45rem;
  right: 0.5rem;
  color: color-mix(in oklab, rgba(245, 215, 110, 0.85) var(--tk), rgb(11 18 32 / 1)) !important;
  opacity: 0.9;
}
.steam-banner__stat--plat {
  border-color: rgba(245, 215, 110, 0.5);
  background:
    linear-gradient(
      160deg,
      rgba(245, 215, 110, 0.2),
      rgba(0, 0, 0, 0.45) 55%
    );
  box-shadow:
    inset 0 1px 0 rgba(255, 236, 170, 0.18),
    0 8px 22px rgba(120, 90, 20, 0.18);
}
.steam-banner__stat--plat .steam-banner__stat-n {
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
}

@media (max-width: 720px) {
  .steam-banner {
    min-height: 0;
  }
  .steam-banner__inner {
    flex-direction: column;
    align-items: stretch;
    gap: 1.1rem;
    min-height: 0;
    padding: 1.4rem 1rem 1.1rem;
  }
  .steam-banner__profile {
    gap: 0.9rem;
  }
  .steam-banner__av {
    width: 88px;
    height: 88px;
    flex-shrink: 0;
    border-radius: 22px;
  }
  .steam-banner__profile-link {
    white-space: nowrap;
    font-size: 0.78rem;
    padding: 0.35rem 0.65rem;
    margin-top: 0.5rem;
  }
  .steam-banner__stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
    width: 100%;
  }
  .steam-banner__stat {
    min-width: 0;
    padding: 0.8rem 0.3rem 0.7rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .steam-banner__stat-n {
    font-size: 1.35rem;
  }
  .steam-banner__stat-l {
    font-size: 0.6rem;
    letter-spacing: 0.06em;
  }
  .steam-banner__stat-ico {
    top: 0.3rem;
    right: 0.35rem;
  }
}
.steam-msg {
  margin: 0;
  padding: 0.65rem 0.85rem;
  border-radius: 10px;
  font-size: 0.9rem;
}
.steam-msg--err {
  background: color-mix(in srgb, #dc2626 12%, var(--panel-card, #fff));
  color: color-mix(in oklab, #b91c1c var(--ck), #ac2723);
  border: 1px solid color-mix(in srgb, #dc2626 28%, transparent);
}
.steam-privacy-hint {
  margin: 0.35rem 0 0.85rem;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--panel-muted, #64748b);
}
.steam-privacy-hint a {
  color: color-mix(in oklab, #1a9fff var(--ck), #0264a5);
  font-weight: 750;
  text-decoration: none;
}
:global(.panel-shell[data-theme="dark"] .steam-privacy-hint) {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
:global(.panel-shell[data-theme="dark"] .steam-privacy-hint a) {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}
.steam-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.steam-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.9rem;
  border-radius: 999px;
  border: 1.5px solid var(--panel-card-border, rgb(15 23 42 / 0.18));
  background: transparent;
  color: var(--panel-muted, #64748b);
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
  text-decoration: none;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}
.steam-tab:hover {
  color: var(--panel-text, #0f172a);
  border-color: color-mix(in srgb, var(--panel-accent, #059669) 45%, transparent);
  background: transparent;
}
.steam-tab--on {
  background: color-mix(in srgb, var(--panel-accent, #047857) 18%, var(--panel-soft, #f1f4f8));
  border-color: var(--panel-accent, #047857);
  color: var(--panel-accent, #047857);
  box-shadow: none;
}
.steam-tab__count {
  font-size: 0.75rem;
  opacity: 0.75;
}
/*
 * Banner/başlık tüm sekmelerde aynı — Keşif’te sorun yok.
 * Kütüphane/Başarım: soft kart dolgusu yok → boş #f5f7fa deniz + toolbar
 * (panel-card #ffffff zeminden DAHA AÇIK) = “sayfa parladı”.
 */
.steam-pane {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.steam-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 0.55rem;
  padding: 0;
  border-radius: 0;
  background: transparent;
  border: none;
}
.steam-search {
  flex: 1 1 200px;
  min-width: 0;
  height: 2.75rem;
  box-sizing: border-box;
  padding: 0 0.95rem;
  border-radius: 12px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #0f172a);
  font-size: 0.9rem;
  box-shadow: none;
}
.steam-search--compact {
  flex: 0 1 240px;
  max-width: 260px;
  min-width: 160px;
}
/* Light: Keşif ile aynı token’lar — ekstra gri kabuk yok */
:global(.panel-shell[data-theme="light"] .steam-hub--shelf .steam-pane) {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 0;
}
.steam-search::placeholder {
  color: var(--panel-muted, #64748b);
  opacity: 1;
}
.steam-sort {
  position: relative;
  flex: 0 0 auto;
}
.steam-sort__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  height: 2.75rem;
  box-sizing: border-box;
  min-width: 10.5rem;
  padding: 0 0.85rem;
  border-radius: 12px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #0f172a);
  cursor: pointer;
  box-shadow: none;
}
.steam-sort__label {
  flex: 1;
  font-size: 0.88rem;
  font-weight: 700;
  text-align: left;
  white-space: nowrap;
}
.steam-view {
  display: inline-flex;
  align-items: stretch;
  height: 2.75rem;
  margin-left: auto;
  padding: 0.2rem;
  border-radius: 12px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
  box-sizing: border-box;
}
.steam-view__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.35rem;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--panel-muted, #64748b);
  cursor: pointer;
}
.steam-view__btn--on {
  background: var(--panel-icon-bg, rgb(105 240 174 / 0.14));
  color: var(--panel-accent, #047857);
}
.steam-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.15rem;
}
.steam-sort__menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 20;
  min-width: 100%;
  margin: 0;
  padding: 0.35rem;
  list-style: none;
  border-radius: 14px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, 0 12px 28px rgb(0 0 0 / 0.22));
}
.steam-sort__opt {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  padding: 0.55rem 0.65rem;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--panel-text, #0f172a);
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
}
.steam-sort__opt:hover {
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
}
.steam-sort__opt--on {
  background: var(--panel-icon-bg, rgb(105 240 174 / 0.12));
  color: var(--panel-accent, #69f0ae);
}
.steam-sort__check {
  margin-left: auto;
  color: var(--panel-accent, #69f0ae);
}
.steam-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.55rem 0.9rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #d97706 50%, var(--panel-card-border));
  background: color-mix(in srgb, #d97706 14%, var(--panel-card, #ffffff));
  color: #9a3412;
  font-size: 0.78rem;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  transition:
    transform 0.12s ease,
    box-shadow 0.12s ease,
    background 0.12s ease;
}
.steam-chip:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgb(15 23 42 / 0.1);
}
.steam-chip:disabled {
  cursor: default;
  opacity: 0.75;
}
.steam-chip--plat {
  border-color: color-mix(in srgb, #ca8a04 50%, var(--panel-card-border));
  background: color-mix(in srgb, #ca8a04 16%, var(--panel-card, #ffffff));
  color: #854d0e;
}
.steam-chip--low {
  border-color: var(--panel-card-border);
  background: var(--panel-soft, #f1f4f8);
  color: var(--panel-muted, #334155);
}
.steam-chip--on {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--panel-accent) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent) 16%, var(--panel-card));
  border-color: var(--panel-accent);
  color: var(--panel-accent);
}
.steam-chip--scan {
  border-color: var(--panel-icon-border);
  background: var(--panel-icon-bg);
  color: var(--panel-accent);
}
:global(.panel-shell[data-theme="dark"] .steam-chip) {
  background: color-mix(in srgb, #f59e0b 18%, var(--panel-card));
  border-color: color-mix(in srgb, #f59e0b 45%, transparent);
  color: color-mix(in oklab, #fde68a var(--ck), #715f09);
}
:global(.panel-shell[data-theme="dark"] .steam-chip--plat) {
  background: color-mix(in srgb, #f5d76e 22%, var(--panel-card));
  border-color: color-mix(in srgb, #f5d76e 50%, transparent);
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
}
:global(.panel-shell[data-theme="dark"] .steam-chip--low) {
  background: color-mix(in srgb, #94a3b8 14%, var(--panel-card));
  border-color: color-mix(in srgb, #94a3b8 35%, transparent);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
:global(.panel-shell[data-theme="dark"] .steam-chip--on) {
  background: color-mix(in srgb, var(--panel-accent) 18%, var(--panel-card));
  border-color: var(--panel-accent);
  color: var(--panel-accent);
}
:global(.panel-shell[data-theme="dark"] .steam-msg--err) {
  background: rgba(180, 40, 60, 0.18);
  color: color-mix(in oklab, #ffb4c0 var(--ck), #904555);
  border-color: rgba(255, 120, 140, 0.28);
}
.steam-skel {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}
.steam-skel__banner {
  position: relative;
  overflow: hidden;
  min-height: 190px;
  border-radius: 22px;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  background: linear-gradient(135deg, color-mix(in srgb, #0a1813 var(--dk), #fff), color-mix(in srgb, #143028 var(--dk), #fff) 55%, color-mix(in srgb, #07140f var(--dk), #fff));
}
.steam-skel__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    110deg,
    transparent 20%,
    color-mix(in srgb, rgba(105, 240, 174, 0.07) var(--gk), rgb(37 99 235 / 0.07)) 48%,
    transparent 70%
  );
  background-size: 220% 100%;
  animation: steam-skel-shine 1.4s ease-in-out infinite;
}
.steam-skel__banner-row {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  padding: 1.5rem;
  min-height: 190px;
}
.steam-skel__av {
  width: 96px;
  height: 96px;
  border-radius: 22px;
  background: rgb(var(--ink) / 0.1);
  flex-shrink: 0;
}
.steam-skel__banner-meta {
  flex: 1 1 160px;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.steam-skel__banner-meta i {
  display: block;
  height: 0.75rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.12);
}
.steam-skel__banner-meta i:nth-child(1) {
  width: 4.5rem;
  height: 1.1rem;
}
.steam-skel__banner-meta i:nth-child(2) {
  width: 9rem;
  height: 1.35rem;
}
.steam-skel__banner-meta i:nth-child(3) {
  width: 11rem;
}
.steam-skel__stats {
  display: flex;
  gap: 0.55rem;
  margin-left: auto;
}
.steam-skel__stats span {
  width: 5.5rem;
  height: 3.6rem;
  border-radius: 14px;
  background: rgb(var(--shade) / calc(0.35 * var(--sh)));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}
.steam-skel__tabs,
.steam-skel__toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.steam-skel__tabs span {
  width: 6.5rem;
  height: 2.2rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-muted, #64748b) 18%, transparent);
}
.steam-skel__search {
  flex: 1 1 200px;
  height: 2.65rem;
  border-radius: 12px;
  background: var(--panel-card, #0c1220);
  border: 1px solid var(--panel-card-border, transparent);
}
.steam-skel__sort {
  width: 11.5rem;
  height: 2.65rem;
  border-radius: 12px;
  background: var(--panel-card, #0c1220);
  border: 1px solid var(--panel-card-border, transparent);
}
.steam-skel__chip {
  width: 8.5rem;
  height: 2.2rem;
  border-radius: 999px;
  background: color-mix(in srgb, #f59e0b 22%, var(--panel-card, #0c1220));
}
@keyframes steam-skel-shine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -80% 0;
  }
}
.steam-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  /* masaüstünde satırda 6 — 8 kolonda kartlar çok küçülüyordu */
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 0.95rem;
  align-items: stretch;
}
@media (max-width: 1100px) {
  .steam-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 720px) {
  .steam-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }
}
.steam-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}
.steam-list > li {
  display: block;
  width: 100%;
}
.steam-grid > li {
  display: flex;
  min-height: 0;
}
.steam-card {
  /* Diğer panel sayfalarındaki Game_Card ile aynı dil: dikey koyu kapak */
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 1px solid rgb(var(--ink) / 0.08);
  border-radius: 14px;
  overflow: hidden;
  background: color-mix(in srgb, #0a0e14 var(--dk), #fff);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  text-align: left;
  text-decoration: none !important;
  cursor: pointer;
  box-shadow: 0 6px 18px rgb(0 0 0 / calc(0.28 * var(--sh)));
  transition:
    border-color 0.18s ease,
    transform 0.18s ease,
    box-shadow 0.18s ease;
}
.steam-card:hover,
.steam-card:focus,
.steam-card:focus-visible,
.steam-card:active,
.steam-card:visited {
  text-decoration: none !important;
  color: inherit;
  outline: none;
}
.steam-card:hover {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  transform: translateY(-3px);
  box-shadow: 0 14px 32px rgb(0 0 0 / calc(0.38 * var(--sh)));
}
.steam-card:hover .steam-card__img {
  transform: scale(1.04);
  filter: brightness(0.88) contrast(1.03) saturate(0.96);
}
.steam-card:hover .steam-card__cta {
  opacity: 1;
  transform: translateY(0);
}
.steam-card--plat {
  border-color: rgba(245, 215, 110, 0.55);
  box-shadow:
    0 6px 18px rgb(0 0 0 / calc(0.28 * var(--sh))),
    0 0 0 1px rgba(245, 215, 110, 0.25);
}
.steam-card--plat:hover {
  border-color: rgba(245, 215, 110, 0.8);
}

.sre {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  gap: 1.2rem;
  padding: clamp(1.2rem, 3vw, 2rem);
  border-radius: 22px;
  color: #e8edf6;
  border: 1px solid rgb(102 192 244 / 0.25);
  background: linear-gradient(160deg, #13202f, #070b13 75%);
  box-shadow: 0 26px 60px -30px rgb(102 192 244 / 0.45);
}
.sre__bg {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(90deg, #0a121d 30%, rgb(10 18 29 / 0.75) 60%, rgb(10 18 29 / 0.35)),
    linear-gradient(0deg, #070b13 5%, transparent 60%),
    var(--hero, none) center right / cover no-repeat;
  opacity: 0.9;
}
.sre__head { display: flex; align-items: center; gap: 1.1rem; }
.sre__icon { position: relative; flex: none; display: grid; place-items: center; width: 4.2rem; height: 4.2rem; border-radius: 20px; color: #66c0f4; background: rgb(102 192 244 / 0.12); border: 1px solid rgb(102 192 244 / 0.3); box-shadow: 0 12px 30px -10px rgb(102 192 244 / 0.6); }
.sre__icon i { position: absolute; width: 4px; height: 4px; border-radius: 50%; background: #cfeaff; animation: sre-twinkle 2.4s ease-in-out infinite; }
.sre__icon i:nth-child(2) { top: 0.7rem; right: 0.8rem; }
.sre__icon i:nth-child(3) { top: 1.6rem; right: 0.45rem; animation-delay: 0.8s; width: 3px; height: 3px; }
.sre__icon i:nth-child(4) { bottom: 0.8rem; left: 0.7rem; animation-delay: 1.5s; width: 3px; height: 3px; }
.sre__eyebrow { display: inline-flex; align-items: center; gap: 0.3rem; font-size: 0.72rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #66c0f4; }
.sre__title { margin: 0.25rem 0 0.3rem; font-size: clamp(1.15rem, 2.4vw, 1.5rem); font-weight: 900; color: #fff; }
.sre__desc { max-width: 36rem; margin: 0; font-size: 0.9rem; line-height: 1.55; color: rgb(226 232 240 / 0.72); }
.sre__lbl { display: flex; align-items: center; gap: 0.4rem; margin: 0.2rem 0 -0.4rem; font-size: 0.84rem; font-weight: 800; color: rgb(226 232 240 / 0.85); }
.sre__games { display: grid; grid-template-columns: repeat(4, minmax(0, 10.5rem)); gap: 0.8rem; margin: 0; padding: 0; list-style: none; }
.sre__games li { display: grid; gap: 0.45rem; }
.sre__game { position: relative; display: block; aspect-ratio: 2 / 3; overflow: hidden; border-radius: 14px; border: 1px solid rgb(255 255 255 / 0.08); box-shadow: 0 14px 30px -14px rgb(0 0 0 / 0.8); transition: transform 0.2s ease, border-color 0.2s ease; }
.sre__game:hover { transform: translateY(-3px); border-color: rgb(102 192 244 / 0.55); }
.sre__game img { width: 100%; height: 100%; object-fit: cover; }
.sre__shade { position: absolute; inset: 0; background: linear-gradient(0deg, rgb(4 8 14 / 0.92), transparent 55%); }
.sre__meta { position: absolute; left: 0.7rem; right: 0.7rem; bottom: 0.6rem; display: grid; gap: 0.1rem; }
.sre__meta strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.86rem; color: #fff; }
.sre__meta small { font-size: 0.72rem; color: rgb(226 232 240 / 0.7); }
.sre__play { display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; height: 2.1rem; border-radius: 10px; font-size: 0.8rem; font-weight: 800; color: #cfeaff; background: rgb(102 192 244 / 0.12); border: 1px solid rgb(102 192 244 / 0.28); text-decoration: none; transition: background 0.2s; }
.sre__play:hover { background: rgb(102 192 244 / 0.22); }
.sre__foot { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; padding-top: 0.9rem; border-top: 1px solid rgb(255 255 255 / 0.07); }
.sre__tip { display: flex; align-items: flex-start; gap: 0.4rem; max-width: 34rem; margin: 0; font-size: 0.78rem; line-height: 1.5; color: rgb(226 232 240 / 0.55); }
.sre__cta { display: inline-flex; align-items: center; gap: 0.45rem; height: 2.7rem; padding: 0 1.2rem; border-radius: 12px; font-weight: 900; font-size: 0.9rem; color: #04121d; background: linear-gradient(135deg, #66c0f4, #a5dcff); box-shadow: 0 10px 26px -10px rgb(102 192 244 / 0.8); transition: transform 0.15s; }
.sre__cta:hover { transform: translateY(-1px); }
@keyframes sre-twinkle { 0%, 100% { opacity: 0.25; } 50% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .sre__icon i { animation: none; } }
@media (max-width: 720px) {
  .sre__head { align-items: flex-start; }
  .sre__icon { width: 3.4rem; height: 3.4rem; border-radius: 16px; }
  .sre__games { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sre__cta { width: 100%; justify-content: center; }
}
:global(.panel-shell[data-theme="light"] .sre) { color: #0f172a; background: linear-gradient(160deg, #eef7fd, #ffffff 75%); border-color: rgb(14 116 168 / 0.22); box-shadow: 0 24px 50px -30px rgb(14 116 168 / 0.45); }
:global(.panel-shell[data-theme="light"] .sre__bg) { background: linear-gradient(90deg, #f4f9fd 35%, rgb(244 249 253 / 0.85) 60%, rgb(244 249 253 / 0.45)), linear-gradient(0deg, #fff 5%, transparent 60%), var(--hero, none) center right / cover no-repeat; }
:global(.panel-shell[data-theme="light"] .sre__title) { color: #0f172a; }
:global(.panel-shell[data-theme="light"] .sre__desc), :global(.panel-shell[data-theme="light"] .sre__lbl) { color: #475569; }
:global(.panel-shell[data-theme="light"] .sre__tip) { color: #64748b; }
:global(.panel-shell[data-theme="light"] .sre__eyebrow), :global(.panel-shell[data-theme="light"] .sre__icon) { color: #0e74a8; }
:global(.panel-shell[data-theme="light"] .sre__play) { color: #0e5f8a; background: rgb(14 116 168 / 0.08); border-color: rgb(14 116 168 / 0.2); }
:global(.panel-shell[data-theme="light"] .sre__foot) { border-color: rgb(15 23 42 / 0.08); }
.steam-recent-empty {
  width: 100%;
  margin: 0.15rem 0 0.5rem;
}
.steam-recent-empty :deep(.panel-empty) {
  margin: 0;
  width: 100%;
  max-width: none;
  box-sizing: border-box;
}

.steam-card--link {
  text-decoration: none !important;
  color: inherit;
}
.steam-card__media {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  aspect-ratio: 2 / 3;
  width: 100%;
  background: color-mix(in srgb, #0a0e14 var(--dk), #fff);
  line-height: 0;
  flex: 1 1 auto;
}
.steam-card__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 18%;
  display: block;
  border: 0;
  outline: none;
  transform: scale(1.001);
  transform-origin: center center;
  filter: brightness(0.78) contrast(1.04) saturate(0.94);
  transition: transform 0.35s ease, filter 0.35s ease;
}
/* Yatay kapak: blur zemin + ortada tam görünen poster */
.steam-card__media--wide {
  background: color-mix(in srgb, #05080c var(--dk), #fff);
}
.steam-card__img--bleed {
  inset: -18%;
  width: auto;
  height: auto;
  min-width: 136%;
  min-height: 136%;
  object-fit: cover;
  object-position: center;
  filter: blur(16px) brightness(0.38) saturate(1.05);
  transform: none;
  z-index: 0;
}
.steam-card__img--fg {
  inset: auto;
  top: 50%;
  left: 50%;
  width: 92%;
  height: auto;
  max-height: 46%;
  object-fit: contain;
  object-position: center;
  transform: translate(-50%, -58%);
  border-radius: 8px;
  box-shadow:
    0 10px 28px rgb(0 0 0 / calc(0.55 * var(--sh))),
    0 0 0 1px rgb(var(--ink) / 0.08);
  filter: brightness(0.92) contrast(1.04) saturate(1.02);
  z-index: 1;
}
.steam-card:hover .steam-card__img--fg {
  transform: translate(-50%, -58%) scale(1.03);
}
.steam-card__media--wide .steam-card__shade {
  z-index: 2;
  background: linear-gradient(
    180deg,
    rgba(0, 0, 0, 0.25) 0%,
    transparent 35%,
    rgba(0, 0, 0, 0.55) 70%,
    rgba(0, 0, 0, 0.92) 100%
  );
}
.steam-card--list .steam-card__img--fg {
  width: 88%;
  max-height: 58%;
  transform: translate(-50%, -50%);
}
.steam-card--list:hover .steam-card__img--fg {
  transform: translate(-50%, -50%) scale(1.03);
}
.steam-card__body,
.steam-card__name,
.steam-card__bar-wrap,
.steam-card__bar-wrap em {
  text-decoration: none !important;
}
.steam-card__shade {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    180deg,
    rgba(0, 0, 0, 0.18) 0%,
    transparent 28%,
    transparent 42%,
    rgba(0, 0, 0, 0.55) 68%,
    rgba(0, 0, 0, 0.92) 100%
  );
}
.steam-card__hours {
  position: absolute;
  top: 0.55rem;
  left: 0.55rem;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.62);
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.25) var(--gk), rgb(37 99 235 / 0.25));
  color: #c8ffe0;
  font-size: 0.72rem;
  font-weight: 700;
  backdrop-filter: blur(6px);
}
.steam-card__plat,
.steam-card__pct {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 800;
  backdrop-filter: blur(6px);
}
.steam-card__plat {
  background: linear-gradient(135deg, #f5d76e, #c9a227);
  color: #1a1405;
  border: 1px solid rgb(var(--ink) / 0.35);
  box-shadow: 0 4px 14px rgba(201, 162, 39, 0.45);
}
.steam-card__pct {
  background: rgba(0, 0, 0, 0.62);
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: #9ff5c0;
}
.steam-card__cta {
  position: absolute;
  right: 0.55rem;
  bottom: 0.55rem;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.18) var(--gk), rgb(37 99 235 / 0.18));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  color: color-mix(in oklab, #9ff5c0 var(--ck), #007343);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  opacity: 0.85;
  transform: translateY(2px);
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.steam-card__sale {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  z-index: 1;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.2) var(--gk), rgb(37 99 235 / 0.2));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.78rem;
  font-weight: 800;
}
.steam-card__body {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.65rem 0.7rem 0.75rem;
  pointer-events: none;
}
.steam-card__name {
  font-size: 0.82rem;
  font-weight: 700;
  color: color-mix(in oklab, #f3f7fb var(--tn), #0f172a);
  line-height: 1.25;
  max-height: calc(1.25em * 2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-shadow: 0 1px 3px rgb(0 0 0 / calc(0.65 * var(--sh)));
}
.steam-card__chev {
  display: none;
}
/* Liste: geniş header + gövde — renkler panel token (aydınlık/koyu) */
.steam-card--list {
  display: grid;
  grid-template-columns: minmax(220px, 32%) minmax(0, 1fr);
  align-items: stretch;
  height: auto;
  min-height: 148px;
  background: var(--panel-card, #0c1220);
  border-color: var(--panel-card-border, rgb(255 255 255 / 0.1));
  box-shadow: var(--panel-card-shadow, 0 6px 18px rgba(0, 0, 0, 0.28));
  color: var(--panel-text, #e8eef7);
}
.steam-card--list:hover,
.steam-card--list:focus,
.steam-card--list:focus-visible,
.steam-card--list:active,
.steam-card--list:visited {
  color: var(--panel-text, #e8eef7);
}
.steam-card--list .steam-card__media {
  aspect-ratio: auto;
  width: 100%;
  height: 100%;
  min-height: 148px;
  flex: none;
}
.steam-card--list .steam-card__img {
  inset: 0 !important;
  top: 0 !important;
  left: 0 !important;
  width: 100% !important;
  height: 100% !important;
  max-height: none !important;
  object-fit: cover;
  object-position: center 20%;
  filter: brightness(0.9) contrast(1.04) saturate(1);
  transform: none !important;
  border-radius: 0 !important;
  box-shadow: none !important;
  z-index: 0;
}
.steam-card--list .steam-card__img--bleed {
  display: none !important;
}
.steam-card--list .steam-card__media--wide {
  background: color-mix(in srgb, #0a0e14 var(--dk), #fff);
}
.steam-card--list:hover .steam-card__img:not(.steam-card__img--bleed) {
  transform: scale(1.03) !important;
  filter: brightness(0.96) contrast(1.05) saturate(1.05);
}
.steam-card--list .steam-card__shade {
  background: linear-gradient(
    90deg,
    transparent 55%,
    rgb(var(--shade) / calc(0.18 * var(--sh))) 100%
  );
}
.steam-card--list .steam-card__body {
  position: relative;
  left: auto;
  right: auto;
  bottom: auto;
  z-index: 1;
  justify-content: center;
  gap: 0.65rem;
  padding: 1rem 2.75rem 1rem 1.25rem;
  pointer-events: none;
}
.steam-card--list .steam-card__name {
  font-size: 1.15rem;
  max-height: none;
  -webkit-line-clamp: 2;
  text-shadow: none;
  color: var(--panel-text, #eafff2);
}
.steam-card__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.45rem 0.65rem;
  width: 100%;
  max-width: 44rem;
}
.steam-card__fact {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.45rem 0.6rem;
  border-radius: 10px;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
}
.steam-card__fact-l {
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.steam-card__fact-v {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
  font-size: 0.88rem;
  font-weight: 750;
  color: var(--panel-text, #eafff2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.steam-card__fact-v--plat {
  color: color-mix(in oklab, #ca8a04 var(--ck), #825700);
}
.steam-card--list .steam-card__bar-wrap {
  max-width: 22rem;
  margin-top: 0.15rem;
}
.steam-card--list .steam-card__bar-wrap em {
  color: var(--panel-muted, #94a3b8);
}
.steam-card--list .steam-card__bar-track {
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 22%, transparent);
}
.steam-card--list .steam-card__chev {
  display: block;
  position: absolute;
  right: 0.85rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--panel-muted, #94a3b8);
}
@media (max-width: 900px) {
  .steam-card--list {
    grid-template-columns: minmax(160px, 38%) minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .steam-search--compact {
    flex: 1 1 100%;
    max-width: none;
  }
  .steam-view {
    margin-left: 0;
  }
  .steam-card--list {
    grid-template-columns: 1fr;
  }
  .steam-card--list .steam-card__media {
    width: 100%;
    min-height: 120px;
    aspect-ratio: 460 / 215;
  }
  .steam-card--list .steam-card__body {
    padding-right: 1.15rem;
  }
  .steam-card--list .steam-card__chev {
    display: none;
  }
}
.steam-card__bar-wrap {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  gap: 0.25rem;
  margin-top: auto;
  min-height: 1.85rem;
}
.steam-card__bar-wrap--muted .steam-card__bar {
  opacity: 0.22;
  background: rgba(148, 163, 184, 0.55);
}
.steam-card__bar-wrap--muted em {
  color: color-mix(in oklab, rgba(200, 255, 224, 0.38) var(--tk), rgb(11 18 32 / 0.58));
}
.steam-card__bar-wrap em {
  font-style: normal;
  font-size: 0.7rem;
  color: color-mix(in oklab, rgba(200, 255, 224, 0.55) var(--tk), rgb(11 18 32 / 0.75));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.steam-card__bar-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  min-width: 0;
}
.steam-card__bar-pct {
  flex-shrink: 0;
  font-size: 0.72rem;
  font-weight: 800;
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
  font-variant-numeric: tabular-nums;
}
.steam-card--list .steam-card__bar-pct {
  color: color-mix(in oklab, #ca8a04 var(--ck), #825700);
}
:global(.panel-shell[data-theme="dark"] .steam-card--list .steam-card__bar-pct) {
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
}
.steam-card__bar-track {
  display: block;
  height: 4px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}
.steam-card__bar {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, color-mix(in srgb, #69f0ae var(--gk), var(--gb)), #f5d76e);
  max-width: 100%;
}
.steam-ach {
  background: color-mix(in srgb, #0b1612 var(--dk), #fff);
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.22) var(--gk), rgb(37 99 235 / 0.22));
  border-radius: 18px;
  overflow: hidden;
  max-height: min(86vh, 780px);
  display: flex;
  flex-direction: column;
}
.steam-ach--plat {
  border-color: rgba(245, 215, 110, 0.45);
  box-shadow: 0 0 0 1px rgba(245, 215, 110, 0.2);
}
.steam-ach__hero {
  position: relative;
  min-height: 150px;
  background-size: cover;
  background-position: center;
  padding: 1rem 1.1rem 1.15rem;
}
.steam-ach__hero-veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    180deg,
    rgba(4, 12, 10, 0.35) 0%,
    rgba(4, 12, 10, 0.88) 100%
  );
}
.steam-ach__close {
  position: absolute;
  top: 0.75rem;
  right: 0.75rem;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  border: 1px solid rgb(var(--ink) / 0.2);
  background: rgb(var(--shade) / calc(0.45 * var(--sh)));
  color: color-mix(in oklab, #eafff2 var(--tn), #0f172a);
  cursor: pointer;
}
.steam-ach__hero-meta {
  position: relative;
  z-index: 1;
  padding-right: 2.5rem;
}
.steam-ach__hero-meta h2 {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
  color: color-mix(in oklab, #f3fff8 var(--tn), #0f172a);
  text-shadow: 0 2px 12px rgb(0 0 0 / calc(0.5 * var(--sh)));
}
.steam-ach__score {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}
.steam-ach__ring {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.steam-ach__ring span {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, #0b1612 var(--dk), #fff);
  color: color-mix(in oklab, #eafff2 var(--tn), #0f172a);
  font-size: 0.82rem;
  font-weight: 800;
}
.steam-ach__score strong {
  display: block;
  color: color-mix(in oklab, #eafff2 var(--tn), #0f172a);
  font-size: 0.95rem;
}
.steam-ach__score p {
  margin: 0.2rem 0 0;
  font-size: 0.8rem;
  color: color-mix(in oklab, rgba(200, 255, 224, 0.6) var(--tk), rgb(11 18 32 / 0.8));
}
.steam-ach__done {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06) !important;
  font-weight: 700;
}
.steam-ach__tools {
  padding: 0.65rem 1.1rem 0;
}
.steam-ach__toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.82rem;
  color: color-mix(in oklab, rgba(200, 255, 224, 0.7) var(--tk), rgb(11 18 32 / 0.9));
  cursor: pointer;
  user-select: none;
}
.steam-ach__list {
  list-style: none;
  margin: 0;
  padding: 0.65rem 1.1rem 1.1rem;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}
.steam-ach__row {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.55rem 0.65rem;
  border-radius: 12px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.08) var(--gk), rgb(37 99 235 / 0.08));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}
.steam-ach__row--off {
  opacity: 0.5;
  background: rgb(var(--shade) / calc(0.28 * var(--sh)));
  border-color: transparent;
}
.steam-ach__row img {
  border-radius: 8px;
  flex-shrink: 0;
  background: #000;
}
.steam-ach__row-text {
  flex: 1;
  min-width: 0;
}
.steam-ach__row strong {
  display: block;
  color: color-mix(in oklab, #eafff2 var(--tn), #0f172a);
  font-size: 0.9rem;
}
.steam-ach__row p {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: color-mix(in oklab, rgba(200, 255, 224, 0.55) var(--tk), rgb(11 18 32 / 0.75));
  line-height: 1.35;
}

.steam-card-export-wrap {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 540px;
  pointer-events: none;
  opacity: 1;
}

.steam-year-card {
  position: relative;
  width: 720px;
  height: auto;
  min-height: 0;
  overflow: hidden;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
  isolation: isolate;
  background: color-mix(in srgb, #0b141c var(--dk), #fff);
  font-family:
    "Segoe UI",
    system-ui,
    -apple-system,
    Roboto,
    "Helvetica Neue",
    Arial,
    sans-serif;
}

.steam-year-card__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.steam-year-card__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.08);
  filter: saturate(1.1);
}

.steam-year-card__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      165deg,
      rgb(11 20 28 / 0.55) 0%,
      rgb(11 20 28 / 0.86) 45%,
      rgb(11 20 28 / 0.96) 100%
    ),
    radial-gradient(
      ellipse 70% 50% at 85% 8%,
      rgba(102, 192, 244, 0.28),
      transparent 55%
    );
}

.steam-year-card__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  box-sizing: border-box;
  height: auto;
  padding: 1.35rem 1.5rem 1.2rem;
}

.steam-year-card__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.9rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: lowercase;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.steam-year-card__brand img {
  width: 1.65rem;
  height: 1.65rem;
  border-radius: 0.4rem;
  object-fit: cover;
}

.steam-year-card__who {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.steam-year-card__who img,
.steam-year-card__avfb {
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 1rem;
  object-fit: cover;
  border: 2px solid color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  flex-shrink: 0;
}

.steam-year-card__avfb {
  display: grid;
  place-items: center;
  background: rgba(102, 192, 244, 0.22);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  font-weight: 900;
}

.steam-year-card__who strong {
  display: block;
  font-size: 1.45rem;
  font-weight: 900;
  letter-spacing: -0.02em;
}

.steam-year-card__who p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.88rem;
  font-weight: 650;
}

.steam-year-card__score {
  display: grid;
  justify-items: start;
  gap: 0.3rem;
  padding: 0.9rem 1rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(8, 20, 16, 0.55) var(--dk), rgb(255 255 255 / 0.55));
}

.steam-year-card__score-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem 0.85rem;
}

.steam-year-card__score-num {
  display: flex;
  align-items: baseline;
  gap: 0.25rem;
}

.steam-year-card__score-num em {
  font-style: normal;
  font-size: 2.6rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.04em;
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.steam-year-card__score-num span {
  font-size: 1rem;
  font-weight: 800;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.steam-year-card__grade {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0.28rem 0.75rem;
  border-radius: 999px;
  font-size: 0.82rem;
  font-weight: 900;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.18) var(--gk), rgb(37 99 235 / 0.18));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.steam-year-card__grade[data-grade="S"] {
  background: rgba(251, 191, 36, 0.2);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.steam-year-card__grade[data-grade="A"] {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}
.steam-year-card__grade[data-grade="B"] {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}
.steam-year-card__grade[data-grade="C"],
.steam-year-card__grade[data-grade="D"] {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.steam-year-card__score p {
  margin: 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.84rem;
  font-weight: 750;
}

.steam-year-card__score small {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.72rem;
  line-height: 1.35;
}

.steam-year-card__lines {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
}

.steam-year-card__lines li {
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font-size: 0.92rem;
  font-weight: 750;
  line-height: 1.35;
}

.steam-year-card__cups {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.steam-year-card__cups span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.7rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.5) var(--dk), rgb(255 255 255 / 0.5));
  font-size: 0.78rem;
  font-weight: 800;
}

.steam-year-card__cups .pt {
  color: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
}
.steam-year-card__cups .b {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}
.steam-year-card__cups .lib {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.steam-year-card__hint {
  margin: 0;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.72rem;
  line-height: 1.4;
}

.steam-year-card__foot {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.15rem;
  padding-top: 0.55rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.72rem;
  font-weight: 700;
}
</style>
