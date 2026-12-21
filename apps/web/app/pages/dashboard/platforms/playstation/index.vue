<script setup lang="ts">
import { toPng } from "html-to-image";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PlatformCardSkeleton from "~/components/panel/PlatformCardSkeleton.vue";
import PsnLinkWizard from "~/components/platforms/PsnLinkWizard.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import PanelPlayerTradingCard from "~/components/panel/PanelPlayerTradingCard.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import {
  clearPortraitCoverFit,
  syncPortraitCoverFit,
} from "~/utils/games/portraitCoverFit";
import {
  calendarYearBounds,
  psnYearTouch,
} from "~/utils/platforms/platformYearTouch";
import {
  scorePsnYear,
  type YearTrophyCounts,
} from "~/utils/platforms/psnYearScore";
import { persistPlayerCardScore } from "~/utils/ranking/playerCardScore";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx, locale } = useAppLocale();
const { $db } = useNuxtApp();
const {
  user,
  linked,
  authBody,
  persistRefreshed,
} = usePsnAuth();

useSeoMeta({
  title: () => `${tx("panel.psn.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

type TabKey = "trophies" | "played";
type HubFilter = "" | "over100" | "PS5" | "PS4";
type SortKey = "progress" | "hours" | "recent";
const tab = ref<TabKey>("trophies");
const loading = ref(false);
const errorMsg = ref("");
const search = ref("");
const hubFilter = ref<HubFilter>("");
const sortBy = ref<SortKey>("recent");
const sortMenuOpen = ref(false);
const sortRoot = ref<HTMLElement | null>(null);

type TrophyTitleRow = {
  npCommunicationId: string;
  npServiceName: string;
  name: string;
  iconUrl: string | null;
  platform: string;
  progress: number;
  definedTrophies: {
    bronze: number;
    silver: number;
    gold: number;
    platinum: number;
  };
  earnedTrophies: {
    bronze: number;
    silver: number;
    gold: number;
    platinum: number;
  };
  lastUpdatedDateTime: string | null;
};

type PlayedRow = {
  titleId: string;
  name: string;
  imageUrl: string | null;
  category: string | null;
  platform?: string | null;
  lastPlayedDateTime: string | null;
  playDuration: string | null;
  playCount?: number | null;
};

const trophyTitles = ref<TrophyTitleRow[]>([]);
const played = ref<PlayedRow[]>([]);

const onlineId = computed(() => String(user.value?.psnOnlineId || "").trim());
const avatarUrl = computed(() => {
  const raw = String(user.value?.psnAvatarUrl || "").trim();
  if (!raw) return "";
  return raw.startsWith("http://") ? `https://${raw.slice(7)}` : raw;
});
const trophyLevel = computed(() => Number(user.value?.psnTrophyLevel || 0));
const isPlus = computed(() => Boolean(user.value?.psnIsPlus));
const trophiesEarned = computed(() => {
  const t = user.value?.psnEarnedTrophies as
    | { bronze?: number; silver?: number; gold?: number; platinum?: number }
    | undefined;
  return {
    bronze: Number(t?.bronze || 0),
    silver: Number(t?.silver || 0),
    gold: Number(t?.gold || 0),
    platinum: Number(t?.platinum || 0),
  };
});

/** ISO-8601 duration → saat (örn. PT228H56M33S) */
function playDurationHours(raw: string | null | undefined) {
  const s = String(raw || "").trim();
  if (!s) return 0;
  // P1DT12H30M15S / PT228H56M33S
  const m = s.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i
  );
  if (!m) return 0;
  const days = Number(m[1] || 0);
  const h = Number(m[2] || 0);
  const min = Number(m[3] || 0);
  const sec = Number(m[4] || 0);
  return days * 24 + h + min / 60 + sec / 3600;
}

function formatHours(hours: number) {
  if (!hours || hours < 0.05) return "";
  if (hours < 1) return `${Math.round(hours * 60)} dk`;
  const rounded = hours >= 100 ? Math.round(hours) : Math.round(hours * 10) / 10;
  return tx("panel.psn.hoursShort").replace("{h}", String(rounded));
}

const psnCardCoverFit = {
  mediaSelector: ".psn-card__media",
  imgBaseClass: "psn-card__img",
  bleedClass: "psn-card__img--bleed",
  fgClass: "psn-card__img--fg",
  mediaWideClass: "psn-card__media--wide",
} as const;

function onPsnCoverLoad(e: Event) {
  syncPortraitCoverFit(e.target as HTMLImageElement, psnCardCoverFit);
}

function onPsnCoverError(e: Event) {
  clearPortraitCoverFit(e.target as HTMLImageElement, psnCardCoverFit);
}

const totalPlayHours = computed(() =>
  played.value.reduce((sum, g) => sum + playDurationHours(g.playDuration), 0)
);

/** Kupa dağılımı (platin yalnızca varsa) */
const trophyParts = computed(() =>
  [
    { key: "pt", n: trophiesEarned.value.platinum, label: tx("panel.psn.trophyPlatinum") },
    { key: "g", n: trophiesEarned.value.gold, label: tx("panel.psn.trophyGold") },
    { key: "s", n: trophiesEarned.value.silver, label: tx("panel.psn.trophySilver") },
    { key: "b", n: trophiesEarned.value.bronze, label: tx("panel.psn.trophyBronze") },
  ].filter((t) => t.key !== "pt" || t.n > 0)
);
const trophyTotal = computed(() => trophyParts.value.reduce((s, t) => s + t.n, 0));
const nfInt = (n: number) => new Intl.NumberFormat("tr-TR").format(n || 0);

/** Son oynanan oyun (banner görseli için) */
const lastPlayedGame = computed(() =>
  [...played.value]
    .filter((g) => g.lastPlayedDateTime)
    .sort((a, b) => String(b.lastPlayedDateTime).localeCompare(String(a.lastPlayedDateTime)))[0] ||
  played.value[0] ||
  null
);

const bannerCover = computed(
  () =>
    played.value[0]?.imageUrl ||
    trophyTitles.value[0]?.iconUrl ||
    avatarUrl.value ||
    ""
);

function normGameName(name: string) {
  return String(name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[®©™]/g, "")
    // II / III / IV → rakam (Alan Wake II ↔ Alan Wake 2)
    .replace(/\biv\b/g, "4")
    .replace(/\biii\b/g, "3")
    .replace(/\bii\b/g, "2")
    .replace(/\b(digital|deluxe|ultimate|standard|complete|game of the year|goty|remastered|remake|edition|ps4|ps5)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nameTokens(name: string) {
  return normGameName(name)
    .split(" ")
    .filter((t) => t.length > 1);
}

/** İki PSN adı aynı oyunu mu? (kupa listesi ↔ oynananlar) */
function namesLikelySame(a: string, b: string) {
  const na = normGameName(a);
  const nb = normGameName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const longSet = new Set(long);
  const hit = short.filter((t) => longSet.has(t)).length;
  return hit >= Math.max(2, Math.ceil(short.length * 0.8));
}

/** Oyun adı → oynama saati (PSN played listesinden) */
const hoursByGameName = computed(() => {
  const map = new Map<string, number>();
  for (const g of played.value) {
    const key = normGameName(g.name);
    if (!key) continue;
    const h = playDurationHours(g.playDuration);
    if (h <= 0) continue;
    map.set(key, Math.max(map.get(key) || 0, h));
  }
  return map;
});

function hoursForTitle(name: string) {
  const key = normGameName(name);
  if (!key) return 0;
  if (hoursByGameName.value.has(key)) return hoursByGameName.value.get(key)!;
  for (const [k, h] of hoursByGameName.value) {
    if (k.includes(key) || key.includes(k)) return h;
  }
  // Token eşleşmesi (isim farkı / ® / II vs 2)
  for (const g of played.value) {
    const h = playDurationHours(g.playDuration);
    if (h <= 0) continue;
    if (namesLikelySame(name, g.name)) return h;
  }
  return 0;
}

/** Kupa adedi oranı — detay sayfası ile aynı (Sony progress ağırlıklıdır, uyuşmaz) */
function trophyCountProgress(g: {
  progress?: number;
  definedTrophies?: {
    bronze?: number;
    silver?: number;
    gold?: number;
    platinum?: number;
  };
  earnedTrophies?: {
    bronze?: number;
    silver?: number;
    gold?: number;
    platinum?: number;
  };
}) {
  const d = g.definedTrophies;
  const e = g.earnedTrophies;
  if (d && e) {
    const total =
      Number(d.bronze || 0) +
      Number(d.silver || 0) +
      Number(d.gold || 0) +
      Number(d.platinum || 0);
    if (total > 0) {
      const earned =
        Number(e.bronze || 0) +
        Number(e.silver || 0) +
        Number(e.gold || 0) +
        Number(e.platinum || 0);
      return Math.round((earned / total) * 100);
    }
  }
  return Math.max(0, Math.min(100, Math.round(Number(g.progress || 0))));
}

const progressByGameName = computed(() => {
  const map = new Map<string, number>();
  for (const g of trophyTitles.value) {
    const key = normGameName(g.name);
    if (!key) continue;
    map.set(key, Math.max(map.get(key) || 0, trophyCountProgress(g)));
  }
  return map;
});

function progressForTitle(name: string) {
  const key = normGameName(name);
  if (!key) return 0;
  if (progressByGameName.value.has(key)) {
    return progressByGameName.value.get(key)!;
  }
  for (const [k, p] of progressByGameName.value) {
    if (k.includes(key) || key.includes(k)) return p;
  }
  return 0;
}

const recentByGameName = computed(() => {
  const map = new Map<string, number>();
  for (const g of played.value) {
    const key = normGameName(g.name);
    if (!key || !g.lastPlayedDateTime) continue;
    const ts = new Date(g.lastPlayedDateTime).getTime();
    if (Number.isNaN(ts)) continue;
    map.set(key, Math.max(map.get(key) || 0, ts));
  }
  return map;
});

function recentTsForTitle(name: string) {
  const key = normGameName(name);
  if (!key) return 0;
  if (recentByGameName.value.has(key)) {
    return recentByGameName.value.get(key)!;
  }
  for (const [k, ts] of recentByGameName.value) {
    if (k.includes(key) || key.includes(k)) return ts;
  }
  return 0;
}

function dateTs(iso: string | null | undefined) {
  if (!iso) return 0;
  const ts = new Date(iso).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

const sortOptions = computed(() => [
  {
    value: "progress" as const,
    label: tx("panel.psn.sortProgress"),
    icon: "mdi-trophy-outline",
  },
  {
    value: "hours" as const,
    label: tx("panel.psn.sortHours"),
    icon: "mdi-clock-outline",
  },
  {
    value: "recent" as const,
    label: tx("panel.psn.sortRecent"),
    icon: "mdi-history",
  },
]);

const sortLabel = computed(
  () => sortOptions.value.find((o) => o.value === sortBy.value)?.label || ""
);

function pickSort(value: SortKey) {
  sortBy.value = value;
  sortMenuOpen.value = false;
}

function onSortDocClick(e: MouseEvent) {
  if (!sortMenuOpen.value || !sortRoot.value) return;
  if (!sortRoot.value.contains(e.target as Node)) sortMenuOpen.value = false;
}

onMounted(() => document.addEventListener("click", onSortDocClick));
onBeforeUnmount(() => document.removeEventListener("click", onSortDocClick));

function matchesPlatform(
  raw: string | null | undefined,
  target: "PS5" | "PS4"
) {
  const s = String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!s) return false;
  return s.includes(target);
}

function playedPlatformRaw(g: PlayedRow) {
  return g.platform || g.category || "";
}

function categoryLabel(raw: string | null | undefined) {
  const key = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!key) return "";
  if (
    key === "ps5_native_game" ||
    key === "ps5_game" ||
    key.includes("ps5_native")
  ) {
    return tx("panel.psn.catPs5Native");
  }
  if (key === "ps4_game" || key === "ps4_native_game") {
    return tx("panel.psn.catPs4");
  }
  if (key.includes("ps4") && key.includes("ps5")) {
    return tx("panel.psn.catPs4Ps5");
  }
  if (key.includes("ps5")) return tx("panel.psn.catPs5");
  if (key.includes("ps4")) return tx("panel.psn.catPs4");
  return String(raw || "").replace(/_/g, " ");
}

function setHubFilter(next: Exclude<HubFilter, "">) {
  hubFilter.value = hubFilter.value === next ? "" : next;
}

function clearHubFilter() {
  hubFilter.value = "";
}

const hasHubFilter = computed(() => hubFilter.value !== "");

const over100hCount = computed(() => {
  if (tab.value === "played") {
    return played.value.filter((g) => playDurationHours(g.playDuration) >= 100)
      .length;
  }
  return trophyTitles.value.filter((g) => hoursForTitle(g.name) >= 100).length;
});

const ps5Count = computed(() => {
  if (tab.value === "played") {
    return played.value.filter((g) =>
      matchesPlatform(playedPlatformRaw(g), "PS5")
    ).length;
  }
  return trophyTitles.value.filter((g) => matchesPlatform(g.platform, "PS5"))
    .length;
});

const ps4Count = computed(() => {
  if (tab.value === "played") {
    return played.value.filter((g) =>
      matchesPlatform(playedPlatformRaw(g), "PS4")
    ).length;
  }
  return trophyTitles.value.filter((g) => matchesPlatform(g.platform, "PS4"))
    .length;
});

const showPsnFilters = computed(
  () => over100hCount.value > 0 || ps5Count.value > 0 || ps4Count.value > 0
);

const filteredTrophies = computed(() => {
  const q = search.value.trim().toLowerCase();
  const f = hubFilter.value;
  let list = trophyTitles.value.filter((t) => {
    if (q && !t.name.toLowerCase().includes(q)) return false;
    if (f === "over100" && hoursForTitle(t.name) < 100) return false;
    if ((f === "PS5" || f === "PS4") && !matchesPlatform(t.platform, f)) {
      return false;
    }
    return true;
  });
  return list.sort((a, b) => {
    if (sortBy.value === "hours") {
      const dh = hoursForTitle(b.name) - hoursForTitle(a.name);
      if (dh !== 0) return dh;
    } else if (sortBy.value === "recent") {
      const ra = Math.max(
        recentTsForTitle(a.name),
        dateTs(a.lastUpdatedDateTime)
      );
      const rb = Math.max(
        recentTsForTitle(b.name),
        dateTs(b.lastUpdatedDateTime)
      );
      if (rb !== ra) return rb - ra;
    } else {
      const dp = trophyCountProgress(b) - trophyCountProgress(a);
      if (dp !== 0) return dp;
    }
    return dateTs(b.lastUpdatedDateTime) - dateTs(a.lastUpdatedDateTime);
  });
});

const filteredPlayed = computed(() => {
  const q = search.value.trim().toLowerCase();
  const f = hubFilter.value;
  let list = played.value.filter((t) => {
    if (q && !t.name.toLowerCase().includes(q)) return false;
    if (f === "over100" && playDurationHours(t.playDuration) < 100) {
      return false;
    }
    if (
      (f === "PS5" || f === "PS4") &&
      !matchesPlatform(playedPlatformRaw(t), f)
    ) {
      return false;
    }
    return true;
  });
  return list.sort((a, b) => {
    if (sortBy.value === "progress") {
      const dp = progressForTitle(b.name) - progressForTitle(a.name);
      if (dp !== 0) return dp;
    } else if (sortBy.value === "recent") {
      return dateTs(b.lastPlayedDateTime) - dateTs(a.lastPlayedDateTime);
    }
    return (
      playDurationHours(b.playDuration) - playDurationHours(a.playDuration)
    );
  });
});

function formatDate(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

async function loadHub() {
  if (!linked.value || !authBody().accessToken) {
    trophyTitles.value = [];
    played.value = [];
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    const [titlesRes, playedRes] = await Promise.all([
      $fetch<{
        success: boolean;
        data?: { titles?: TrophyTitleRow[] };
        refreshedToken?: any;
      }>("/api/psn/titles", {
        method: "POST",
        body: { ...authBody(), limit: 200 },
      }),
      $fetch<{
        success: boolean;
        data?: { titles?: PlayedRow[] };
        refreshedToken?: any;
      }>("/api/psn/played", {
        method: "POST",
        body: { ...authBody(), limit: 200 },
      }),
    ]);

    await persistRefreshed(titlesRes.refreshedToken || playedRes.refreshedToken);
    trophyTitles.value = titlesRes.data?.titles || [];
    played.value = playedRes.data?.titles || [];
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.psn.loadFail");
    trophyTitles.value = [];
    played.value = [];
  } finally {
    loading.value = false;
  }
}

watch(
  linked,
  (ok) => {
    if (ok) loadHub();
  },
  { immediate: true }
);

watch(locale, () => {
  if (linked.value) loadHub();
});

const cardYear = computed(() => new Date().getFullYear());
const yearPlay = computed(() => psnYearTouch(played.value, cardYear.value));

const yearTrophies = ref<YearTrophyCounts>({
  bronze: 0,
  silver: 0,
  gold: 0,
  platinum: 0,
});
const yearTrophiesReady = ref(false);
const cardBuilding = ref(false);
const cardScanProgress = ref("");
const cardExportRef = ref<HTMLElement | null>(null);
/** Export’ta CORS yok: proxy → data URL */
const cardCoverDataUrl = ref("");
const cardAvatarDataUrl = ref("");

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

const yearScore = computed(() =>
  scorePsnYear({
    yearHours: yearPlay.value.hoursApprox,
    gamesTouched: yearPlay.value.gamesTouched,
    trophies: yearTrophies.value,
  })
);

const yearTrophyTotal = computed(
  () =>
    yearTrophies.value.bronze +
    yearTrophies.value.silver +
    yearTrophies.value.gold +
    yearTrophies.value.platinum
);

const cardTradingStats = computed(() => [
  {
    code: "HRS",
    value: Math.round(totalPlayHours.value || 0),
  },
  {
    code: "YRH",
    value: yearPlay.value.hoursApprox,
  },
  {
    code: "TRO",
    value:
      trophiesEarned.value.bronze +
      trophiesEarned.value.silver +
      trophiesEarned.value.gold +
      trophiesEarned.value.platinum,
  },
  {
    code: "PLT",
    value: Number(trophiesEarned.value.platinum || 0),
  },
  {
    code: "GMS",
    value: yearPlay.value.gamesTouched,
  },
  {
    code: "LVL",
    value: trophyLevel.value || "—",
  },
]);

const yearScoreGradeLabel = computed(() => {
  const g = yearScore.value.grade;
  if (g === "S") return tx("panel.psn.cardGradeS");
  if (g === "A") return tx("panel.psn.cardGradeA");
  if (g === "B") return tx("panel.psn.cardGradeB");
  if (g === "C") return tx("panel.psn.cardGradeC");
  return tx("panel.psn.cardGradeD");
});

const cardHoursLine = computed(() =>
  tx("panel.psn.cardLineHours")
    .replace("{h}", String(yearPlay.value.hoursApprox))
    .replace("{y}", String(cardYear.value))
);

const cardGamesLine = computed(() =>
  tx("panel.psn.cardLineGames")
    .replace("{n}", String(yearPlay.value.gamesTouched))
    .replace("{y}", String(cardYear.value))
);

const cardTrophiesLine = computed(() =>
  tx("panel.psn.cardLineTrophies")
    .replace("{n}", String(yearTrophyTotal.value))
    .replace("{y}", String(cardYear.value))
);

function emptyYearTrophies(): YearTrophyCounts {
  return { bronze: 0, silver: 0, gold: 0, platinum: 0 };
}

/** Bu yıl kazanılan kupalar — lastUpdated bu yılda olan başlıklardan earnedDateTime tarar */
async function scanYearTrophies() {
  const { startMs, endMs } = calendarYearBounds(cardYear.value);
  const candidates = [...trophyTitles.value]
    .filter((t) => {
      if (!t.lastUpdatedDateTime) return false;
      const ms = new Date(t.lastUpdatedDateTime).getTime();
      return Number.isFinite(ms) && ms >= startMs && ms < endMs;
    })
    .sort((a, b) => {
      const ta = a.lastUpdatedDateTime
        ? new Date(a.lastUpdatedDateTime).getTime()
        : 0;
      const tb = b.lastUpdatedDateTime
        ? new Date(b.lastUpdatedDateTime).getTime()
        : 0;
      return tb - ta;
    })
    .slice(0, 28);

  const counts = emptyYearTrophies();
  if (!candidates.length) {
    yearTrophies.value = counts;
    yearTrophiesReady.value = true;
    return counts;
  }

  let done = 0;
  const total = candidates.length;
  const queue = [...candidates];
  const concurrency = 3;

  async function worker() {
    while (queue.length) {
      const title = queue.shift();
      if (!title) return;
      try {
        const res = await $fetch<{
          success: boolean;
          data?: {
            trophies?: Array<{
              earned?: boolean;
              earnedDateTime?: string | null;
              trophyType?: string;
            }>;
          };
          refreshedToken?: any;
        }>("/api/psn/title-trophies", {
          method: "POST",
          body: {
            ...authBody(),
            npCommunicationId: title.npCommunicationId,
            npServiceName: title.npServiceName,
          },
        });
        await persistRefreshed(res.refreshedToken);
        for (const t of res.data?.trophies || []) {
          if (!t.earned || !t.earnedDateTime) continue;
          const ms = new Date(t.earnedDateTime).getTime();
          if (!Number.isFinite(ms) || ms < startMs || ms >= endMs) continue;
          const typ = String(t.trophyType || "").toLowerCase();
          if (typ === "platinum") counts.platinum += 1;
          else if (typ === "gold") counts.gold += 1;
          else if (typ === "silver") counts.silver += 1;
          else counts.bronze += 1;
        }
      } catch {
        /* tek başlık hatası kartı bozmasın */
      } finally {
        done += 1;
        cardScanProgress.value = `${done}/${total}`;
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, total) }, () => worker())
  );
  yearTrophies.value = { ...counts };
  yearTrophiesReady.value = true;
  return counts;
}

type PlayerCardShareMode = "download" | "x" | "whatsapp" | "instagram";

function psnCardFileName() {
  return `npmrungame-psn-${cardYear.value}-${onlineId.value || "player"}.png`;
}

function downloadPlayerCardPng(dataUrl: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = psnCardFileName();
  a.click();
}

async function deliverPlayerCard(
  dataUrl: string,
  mode: PlayerCardShareMode
) {
  const shareText = tx("panel.psn.cardShareText").replace(
    "{y}",
    String(cardYear.value)
  );
  const site = "https://npmrungame.com";

  if (mode === "download") {
    downloadPlayerCardPng(dataUrl);
    return;
  }

  try {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], psnCardFileName(), { type: "image/png" });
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
  if (cardBuilding.value || !linked.value) return;
  cardBuilding.value = true;
  cardScanProgress.value = "";
  yearTrophiesReady.value = false;
  cardCoverDataUrl.value = "";
  cardAvatarDataUrl.value = "";
  try {
    await scanYearTrophies();
    cardScanProgress.value = tx("panel.psn.cardBuilding");
    const [cover, avatar] = await Promise.all([
      remoteToDataUrl(bannerCover.value),
      remoteToDataUrl(avatarUrl.value),
    ]);
    cardCoverDataUrl.value = cover;
    cardAvatarDataUrl.value = avatar || cover || "";
    await nextTick();
    const root = cardExportRef.value;
    if (!root) return;
    const imgs = Array.from(root.querySelectorAll("img"));
    await Promise.all(imgs.map((img) => waitImg(img)));
    await new Promise((r) => setTimeout(r, 60));

    // Google Fonts cssRules CORS patlıyor → skipFonts; yükseklik içeriğe göre
    const rect = root.getBoundingClientRect();
    const exportH = Math.max(760, Math.ceil(rect.height));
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
        source: "psn",
      });
    }
    await deliverPlayerCard(dataUrl, mode);
  } catch (e) {
    console.warn("[psn] player card failed", e);
  } finally {
    cardBuilding.value = false;
    cardScanProgress.value = "";
    cardCoverDataUrl.value = "";
    cardAvatarDataUrl.value = "";
  }
}
</script>

<template>
  <div class="psn-hub">
    <header class="psn-hub__head" :class="{ 'psn-hub__head--over': linked }">
      <div v-if="!linked">
        <PanelPageTitle :text="tx('panel.psn.title')" />
        <p class="psn-hub__sub">{{ tx("panel.psn.subtitle") }}</p>
      </div>
      <h1 v-else class="sr-only">{{ tx("panel.psn.title") }}</h1>
      <div v-if="linked" class="psn-hub__actions">
        <button
          type="button"
          class="psn-btn"
          :disabled="loading || cardBuilding"
          :title="tx('panel.psn.refresh')"
          @click="loadHub"
        >
          <v-icon icon="mdi-refresh" size="18" :class="{ 'psn-spin': loading }" />
          <span class="psn-btn__txt">{{ tx("panel.psn.refresh") }}</span>
        </button>
      </div>
    </header>

    <PanelEmptyState
      v-if="!linked"
      icon="mdi-sony-playstation"
      :title="tx('panel.psn.connectTitle')"
      :description="tx('panel.psn.connectBody')"
    >
      <PsnLinkWizard center :connect-text="tx('panel.psn.openAccount')" />
    </PanelEmptyState>

    <template v-else>
      <section class="psn-banner psn-banner--art k-dark">
        <PlatformHeroArt
          :game="lastPlayedGame?.name"
          :fallback="lastPlayedGame?.imageUrl || bannerCover || null"
          tint="#2f8fff"
          logo="mdi-sony-playstation"
          fade
        />

        <div class="psn-banner__body">
          <div class="psn-banner__identity">
            <img
              v-if="avatarUrl"
              :src="avatarUrl"
              alt=""
              class="psn-banner__av"
              referrerpolicy="no-referrer"
            />
            <span v-else class="psn-banner__av psn-banner__av--fb">
              <v-icon icon="mdi-sony-playstation" size="36" />
            </span>
            <div class="psn-banner__who">
              <div class="psn-banner__name-row">
                <strong>{{ onlineId }}</strong>
                <span v-if="isPlus" class="psn-banner__plus">{{
                  tx("panel.psn.plus")
                }}</span>
              </div>
              <p v-if="trophyLevel">
                {{ tx("panel.psn.trophyLevel") }} · {{ trophyLevel }}
              </p>
            </div>
          </div>

          <!-- İki kart: solda kupa dağılımı, sağda oyun ve süre -->
          <div class="psn-sum">
            <div class="psn-sum__card psn-tro" :aria-label="tt('Kupa sayıları')">
              <div class="psn-tro__head">
                <span class="psn-badge psn-badge--blue"><v-icon icon="mdi-trophy-variant" size="20" /></span>
                <div>
                  <em class="psn-big">{{ nfInt(trophyTotal) }}</em>
                  <span class="psn-cap">{{ tt("Toplam kupa") }}</span>
                </div>
              </div>
              <div class="psn-tro__bar" aria-hidden="true">
                <span
                  v-for="t in trophyParts"
                  :key="t.key"
                  :class="`psn-tro__seg psn-tro__seg--${t.key}`"
                  :style="{ flexGrow: t.n }"
                />
              </div>
              <ul class="psn-tro__legend">
                <li v-for="t in trophyParts" :key="t.key" :class="`psn-tro__leg--${t.key}`">
                  <v-icon icon="mdi-trophy" size="16" class="psn-tro__ico" aria-hidden="true" />
                  <strong>{{ nfInt(t.n) }}</strong>
                  <span>{{ t.label }}</span>
                </li>
              </ul>
            </div>
            <div class="psn-sum__card psn-kpi">
              <div class="psn-kpi__item">
                <span class="psn-badge psn-badge--violet"><v-icon icon="mdi-gamepad-variant-outline" size="20" /></span>
                <div>
                  <em class="psn-big">{{ played.length || trophyTitles.length || 0 }}</em>
                  <span class="psn-cap">{{ tx("panel.psn.gamesLabel") }}</span>
                </div>
              </div>
              <div class="psn-kpi__item">
                <span class="psn-badge psn-badge--teal"><v-icon icon="mdi-clock-outline" size="20" /></span>
                <div>
                  <em class="psn-big">{{ formatHours(totalPlayHours) || (loading ? "…" : "—") }}</em>
                  <span class="psn-cap">{{ tx("panel.psn.totalHours") }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <p v-if="errorMsg" class="psn-err">{{ errorMsg }}</p>

      <div class="psn-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'trophies'"
          :class="{ 'psn-tabs__btn--on': tab === 'trophies' }"
          @click="tab = 'trophies'"
        >
          <v-icon icon="mdi-trophy-outline" size="16" />
          {{ tx("panel.psn.tabTrophies") }}
          <em>{{ trophyTitles.length }}</em>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="tab === 'played'"
          :class="{ 'psn-tabs__btn--on': tab === 'played' }"
          @click="tab = 'played'"
        >
          <v-icon icon="mdi-gamepad-variant-outline" size="16" />
          {{ tx("panel.psn.tabPlayed") }}
          <em>{{ played.length }}</em>
        </button>
      </div>

      <div v-if="showPsnFilters" class="psn-filters">
        <button
          v-if="over100hCount > 0"
          type="button"
          class="psn-chip psn-chip--hours"
          :class="{ 'psn-chip--on': hubFilter === 'over100' }"
          :aria-pressed="hubFilter === 'over100'"
          @click="setHubFilter('over100')"
        >
          <v-icon
            :icon="hubFilter === 'over100' ? 'mdi-check-circle' : 'mdi-clock-outline'"
            size="16"
          />
          {{
            tx("panel.psn.filterOver100").replace(
              "{n}",
              String(over100hCount)
            )
          }}
        </button>
        <button
          v-if="ps5Count > 0"
          type="button"
          class="psn-chip"
          :class="{ 'psn-chip--on': hubFilter === 'PS5' }"
          :aria-pressed="hubFilter === 'PS5'"
          @click="setHubFilter('PS5')"
        >
          <v-icon
            :icon="hubFilter === 'PS5' ? 'mdi-check-circle' : 'mdi-sony-playstation'"
            size="16"
          />
          {{ tx("panel.psn.filterPs5").replace("{n}", String(ps5Count)) }}
        </button>
        <button
          v-if="ps4Count > 0"
          type="button"
          class="psn-chip"
          :class="{ 'psn-chip--on': hubFilter === 'PS4' }"
          :aria-pressed="hubFilter === 'PS4'"
          @click="setHubFilter('PS4')"
        >
          <v-icon
            :icon="hubFilter === 'PS4' ? 'mdi-check-circle' : 'mdi-sony-playstation'"
            size="16"
          />
          {{ tx("panel.psn.filterPs4").replace("{n}", String(ps4Count)) }}
        </button>
        <button
          v-if="hasHubFilter"
          type="button"
          class="psn-chip psn-chip--clear"
          @click="clearHubFilter"
        >
          <v-icon icon="mdi-filter-off-outline" size="16" />
          {{ tx("panel.psn.clearFilters") }}
        </button>
      </div>

      <div class="psn-toolbar">
        <label class="psn-search">
          <v-icon icon="mdi-magnify" size="18" />
          <input
            v-model="search"
            type="search"
            :placeholder="tx('panel.psn.search')"
          />
        </label>

        <div ref="sortRoot" class="psn-sort">
          <button
            type="button"
            class="psn-sort__btn"
            :aria-expanded="sortMenuOpen"
            :aria-label="tx('panel.psn.sortLabel')"
            @click="sortMenuOpen = !sortMenuOpen"
          >
            <v-icon icon="mdi-sort" size="16" />
            <span class="psn-sort__label">{{ sortLabel }}</span>
            <v-icon
              :icon="sortMenuOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              size="18"
            />
          </button>
          <ul v-if="sortMenuOpen" class="psn-sort__menu" role="listbox">
            <li v-for="opt in sortOptions" :key="opt.value">
              <button
                type="button"
                class="psn-sort__opt"
                :class="{ 'psn-sort__opt--on': sortBy === opt.value }"
                role="option"
                :aria-selected="sortBy === opt.value"
                @click="pickSort(opt.value)"
              >
                <v-icon :icon="opt.icon" size="16" />
                {{ opt.label }}
                <v-icon
                  v-if="sortBy === opt.value"
                  class="psn-sort__check"
                  icon="mdi-check"
                  size="16"
                />
              </button>
            </li>
          </ul>
        </div>
      </div>

      <PlatformCardSkeleton v-if="loading" variant="psn" :count="12" />

      <ul v-else-if="tab === 'trophies'" class="psn-grid psn-grid--trophies">
        <li v-if="!filteredTrophies.length" class="psn-empty">
          {{ tx("panel.psn.emptyTrophies") }}
        </li>
        <li v-for="g in filteredTrophies" :key="g.npCommunicationId">
          <NuxtLink
            class="psn-card"
            :to="{
              path: `/dashboard/platforms/playstation/games/${encodeURIComponent(g.npCommunicationId)}`,
              query: {
                name: g.name,
                service: g.npServiceName,
                platform: g.platform,
                img: g.iconUrl || undefined,
              },
            }"
          >
            <div class="psn-card__media">
              <img
                v-if="g.iconUrl"
                :src="g.iconUrl"
                :alt="g.name"
                class="psn-card__img"
                loading="lazy"
                referrerpolicy="no-referrer"
                @load="onPsnCoverLoad"
                @error="onPsnCoverError"
              />
              <div v-else class="psn-card__ph">
                <v-icon icon="mdi-trophy-outline" size="28" />
              </div>
            </div>
            <div class="psn-card__body">
              <strong :title="g.name">{{ g.name }}</strong>
              <span>
                {{ pctText(trophyCountProgress(g)) }}
                <template v-if="g.platform"> · {{ g.platform }}</template>
              </span>
              <div class="psn-card__hours-slot">
                <span
                  v-if="formatHours(hoursForTitle(g.name))"
                  class="psn-hours-chip"
                >
                  <v-icon icon="mdi-clock-outline" size="14" />
                  {{ formatHours(hoursForTitle(g.name)) }}
                </span>
              </div>
              <div class="psn-card__bar">
                <i
                  :style="{
                    width: `${Math.min(100, trophyCountProgress(g))}%`,
                  }"
                />
              </div>
              <small v-if="g.lastUpdatedDateTime">
                {{ formatDate(g.lastUpdatedDateTime) }}
              </small>
            </div>
          </NuxtLink>
        </li>
      </ul>

      <ul v-else class="psn-grid">
        <li v-if="!filteredPlayed.length" class="psn-empty">
          {{ tx("panel.psn.emptyPlayed") }}
        </li>
        <li v-for="g in filteredPlayed" :key="g.titleId">
          <article class="psn-card psn-card--static">
            <div class="psn-card__media">
              <img
                v-if="g.imageUrl"
                :src="g.imageUrl"
                :alt="g.name"
                class="psn-card__img"
                loading="lazy"
                referrerpolicy="no-referrer"
                @load="onPsnCoverLoad"
                @error="onPsnCoverError"
              />
              <div v-else class="psn-card__ph">
                <v-icon icon="mdi-gamepad-variant-outline" size="28" />
              </div>
            </div>
            <div class="psn-card__body">
              <strong :title="g.name">{{ g.name }}</strong>
              <span v-if="categoryLabel(g.category)">{{
                categoryLabel(g.category)
              }}</span>
              <div class="psn-card__hours-slot">
                <span
                  v-if="formatHours(playDurationHours(g.playDuration))"
                  class="psn-hours-chip"
                >
                  <v-icon icon="mdi-clock-outline" size="14" />
                  {{ formatHours(playDurationHours(g.playDuration)) }}
                </span>
              </div>
              <small v-if="g.lastPlayedDateTime">
                {{ formatDate(g.lastPlayedDateTime) }}
              </small>
            </div>
          </article>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.psn-hub {
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0 2rem;
}

.psn-hub__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.psn-hub__sub {
  margin: 0.35rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
}

.psn-hub__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.psn-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.3rem;
  padding: 0.4rem 0.85rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(0, 112, 209, 0.4);
  background: rgba(0, 112, 209, 0.12);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.psn-btn:disabled {
  opacity: 0.65;
  cursor: default;
}

.psn-share-btn {
  position: relative;
  isolation: isolate;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  min-height: 3.05rem;
  padding: 0.45rem 0.85rem 0.45rem 0.5rem;
  border: 1px solid rgba(94, 179, 255, 0.45);
  border-radius: 1rem;
  background:
    linear-gradient(
      135deg,
      rgba(0, 112, 209, 0.28),
      rgba(94, 179, 255, 0.1) 55%,
      color-mix(in srgb, rgba(7, 16, 28, 0.95) var(--dk), rgb(255 255 255 / 0.95))
    ),
    color-mix(in srgb, #071018 var(--dk), #fff);
  color: color-mix(in oklab, #e8f4ff var(--tn), #0f172a);
  box-shadow:
    0 0 0 1px rgba(94, 179, 255, 0.08) inset,
    0 12px 28px rgb(0 0 0 / calc(0.28 * var(--sh)));
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
}
.psn-share-btn:hover:not(:disabled) {
  border-color: rgba(94, 179, 255, 0.75);
  transform: translateY(-1px);
  box-shadow:
    0 0 0 1px rgba(94, 179, 255, 0.14) inset,
    0 16px 34px rgb(0 0 0 / calc(0.34 * var(--sh))),
    0 0 28px rgba(0, 112, 209, 0.22);
}
.psn-share-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}
.psn-share-btn__glow {
  position: absolute;
  inset: -40% -20% auto;
  height: 70%;
  background: radial-gradient(
    ellipse at center,
    rgba(94, 179, 255, 0.3),
    transparent 70%
  );
  pointer-events: none;
  z-index: 0;
  animation: psn-share-glow 3.2s ease-in-out infinite;
}
.psn-share-btn__icon {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 0.75rem;
  background: linear-gradient(160deg, #7ec8ff, #3aa0ff 55%, #0070d1);
  color: #031018;
  box-shadow: 0 6px 16px rgba(0, 112, 209, 0.4);
}
.psn-share-btn__copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.05rem;
  min-width: 0;
  text-align: left;
}
.psn-share-btn__copy small {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgba(158, 210, 255, 0.82) var(--tk), rgb(11 18 32 / 1));
}
.psn-share-btn__copy strong {
  font-size: 0.86rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.15;
  white-space: nowrap;
}
.psn-share-btn__chev {
  position: relative;
  z-index: 1;
  color: color-mix(in oklab, rgba(158, 210, 255, 0.9) var(--tk), rgb(11 18 32 / 1));
}
.psn-share-menu {
  margin-top: 0.15rem;
  padding: 0.35rem !important;
  border: 1px solid rgba(94, 179, 255, 0.2) !important;
  border-radius: 0.95rem !important;
  background:
    linear-gradient(180deg, rgba(0, 112, 209, 0.1), transparent 40%),
    color-mix(in srgb, #071018 var(--dk), #fff) !important;
  box-shadow: 0 18px 40px rgb(0 0 0 / calc(0.45 * var(--sh))) !important;
}
.psn-share-item {
  border-radius: 0.7rem !important;
  min-height: 2.55rem !important;
}
.psn-share-item :deep(.v-list-item-title) {
  font-size: 0.86rem;
  font-weight: 700;
}
.psn-share-ico {
  display: inline-grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  margin-inline-end: 0.55rem;
  border-radius: 0.55rem;
  color: color-mix(in oklab, #e8f4ff var(--tn), #0f172a);
}
.psn-share-ico--dl {
  background: rgba(94, 179, 255, 0.18);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}
.psn-share-ico--x {
  background: rgba(148, 163, 184, 0.18);
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}
.psn-share-ico--wa {
  background: rgba(37, 211, 102, 0.18);
  color: color-mix(in oklab, #25d366 var(--ck), #027433);
}
.psn-share-ico--ig {
  background: rgba(225, 48, 108, 0.18);
  color: color-mix(in oklab, #f77737 var(--ck), #9e3f02);
}
@keyframes psn-share-glow {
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

.psn-card-export-wrap {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 540px;
  pointer-events: none;
  opacity: 1;
}

.psn-year-card {
  position: relative;
  width: 720px;
  height: auto;
  min-height: 0;
  overflow: hidden;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
  isolation: isolate;
  background: color-mix(in srgb, #050a14 var(--dk), #fff);
  font-family:
    "Segoe UI",
    system-ui,
    -apple-system,
    Roboto,
    "Helvetica Neue",
    Arial,
    sans-serif;
}

.psn-year-card__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.psn-year-card__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.08);
  filter: saturate(1.1);
}

.psn-year-card__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      165deg,
      rgb(5 10 20 / 0.55) 0%,
      rgb(5 10 20 / 0.84) 45%,
      rgb(5 10 20 / 0.96) 100%
    ),
    radial-gradient(
      ellipse 70% 50% at 85% 8%,
      rgba(0, 112, 209, 0.35),
      transparent 55%
    );
}

.psn-year-card__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  box-sizing: border-box;
  height: auto;
  padding: 1.35rem 1.5rem 1.2rem;
}

.psn-year-card__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.9rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: lowercase;
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
}

.psn-year-card__brand img {
  width: 1.65rem;
  height: 1.65rem;
  border-radius: 0.4rem;
  object-fit: cover;
}

.psn-year-card__who {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.psn-year-card__who img,
.psn-year-card__avfb {
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 1rem;
  object-fit: cover;
  border: 2px solid rgba(126, 200, 255, 0.45);
  flex-shrink: 0;
}

.psn-year-card__avfb {
  display: grid;
  place-items: center;
  background: rgba(0, 112, 209, 0.25);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}

.psn-year-card__who strong {
  display: block;
  font-size: 1.45rem;
  font-weight: 900;
  letter-spacing: -0.02em;
}

.psn-year-card__who p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.88rem;
  font-weight: 650;
}

.psn-year-card__score {
  display: grid;
  justify-items: start;
  gap: 0.3rem;
  padding: 0.9rem 1rem;
  border-radius: 1rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(8, 20, 16, 0.55) var(--dk), rgb(255 255 255 / 0.55));
}

.psn-year-card__score-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem 0.85rem;
}

.psn-year-card__score-num {
  display: flex;
  align-items: baseline;
  gap: 0.25rem;
}

.psn-year-card__score-num em {
  font-style: normal;
  font-size: 2.6rem;
  font-weight: 900;
  line-height: 1;
  letter-spacing: -0.04em;
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.psn-year-card__score-num span {
  font-size: 1rem;
  font-weight: 800;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.psn-year-card__grade {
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

.psn-year-card__grade[data-grade="S"] {
  background: rgba(251, 191, 36, 0.2);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}
.psn-year-card__grade[data-grade="A"] {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}
.psn-year-card__grade[data-grade="B"] {
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}
.psn-year-card__grade[data-grade="C"],
.psn-year-card__grade[data-grade="D"] {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.psn-year-card__score p {
  margin: 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.84rem;
  font-weight: 750;
}

.psn-year-card__score small {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.72rem;
  line-height: 1.35;
}

.psn-year-card__lines {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.45rem;
}

.psn-year-card__lines li {
  padding: 0.7rem 0.85rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font-size: 0.92rem;
  font-weight: 750;
  line-height: 1.35;
}

.psn-year-card__cups {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.psn-year-card__cups span {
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

.psn-year-card__cups i {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: currentColor;
}

.psn-year-card__cups .pt {
  color: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
}
.psn-year-card__cups .g {
  color: color-mix(in oklab, #ffd700 var(--ck), #725f02);
}
.psn-year-card__cups .s {
  color: color-mix(in oklab, #c0c0c0 var(--tk), #0b1220);
}
.psn-year-card__cups .b {
  color: color-mix(in oklab, #cd7f32 var(--ck), #8c4f05);
}

.psn-year-card__hint {
  margin: 0;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.72rem;
  line-height: 1.4;
}

.psn-year-card__foot {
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

.psn-banner {
  position: relative;
  overflow: hidden;
  margin-bottom: 1.1rem;
  border-radius: 1.25rem;
  border: 1px solid rgba(0, 112, 209, 0.35);
  min-height: 11.5rem;
  isolation: isolate;
}

/* Büyük banner: son oynanan oyunun görseli, alt kenarı sayfaya karışır (Xbox'takiyle aynı) */
.psn-banner--art {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-height: clamp(20rem, 34vw, 26rem);
  margin-bottom: 0.6rem;
  border: 0;
  border-radius: 1.25rem 1.25rem 0 0;
}
.psn-banner--art .psn-banner__body {
  padding: 5rem 1.5rem 1.6rem;
}
.psn-banner--art .psn-banner__who strong {
  font-size: clamp(1.4rem, 2.8vw, 2rem);
  text-shadow: 0 2px 14px rgb(0 0 0 / 0.6);
}
/* Bağlıyken yenile düğmesi bannerın sol üstünde durur */
.psn-hub {
  position: relative;
}
.psn-hub__head--over {
  position: absolute;
  top: 1.4rem;
  left: 1.4rem;
  z-index: 3;
  margin: 0;
}
.psn-hub__head--over {
  top: 1.1rem;
  left: 1.2rem;
}
/* Banner üstünde yalnızca ikon: yer kaplamasın */
.psn-hub__head--over .psn-btn {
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
.psn-hub__head--over .psn-btn:hover:not(:disabled) {
  background: rgb(8 12 22 / 0.8);
}
.psn-hub__head--over .psn-btn__txt {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
.psn-spin {
  animation: psn-spin 0.9s linear infinite;
}
@keyframes psn-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (max-width: 640px) {
  .psn-banner--art .psn-banner__body {
    padding: 4rem 0.9rem 1.2rem;
  }
}
.psn-banner__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.psn-banner__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.06);
  filter: saturate(1.1);
}

.psn-banner__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      115deg,
      rgb(6 10 20 / 0.92) 0%,
      rgb(6 10 20 / 0.78) 48%,
      rgb(6 10 20 / 0.55) 100%
    ),
    radial-gradient(
      ellipse 55% 80% at 100% 0%,
      rgba(0, 112, 209, 0.35),
      transparent 55%
    );
}

.psn-banner__body {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem 1.25rem;
  padding: 1.25rem 1.3rem 1.15rem;
}

.psn-banner__identity {
  display: flex;
  align-items: center;
  gap: 1rem;
  min-width: 0;
}

.psn-banner__av {
  width: 5.25rem;
  height: 5.25rem;
  border-radius: 1.05rem;
  object-fit: cover;
  border: 2px solid rgba(126, 200, 255, 0.45);
  box-shadow: 0 12px 28px rgb(0 0 0 / calc(0.4 * var(--sh)));
  flex-shrink: 0;
}

.psn-banner__av--fb {
  display: grid;
  place-items: center;
  background: rgba(0, 112, 209, 0.25);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}

.psn-banner__name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.psn-banner__who strong {
  display: block;
  font-size: 1.45rem;
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.15;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
}

.psn-banner__plus {
  display: inline-flex;
  align-items: center;
  min-height: 1.45rem;
  padding: 0.1rem 0.5rem;
  border-radius: 999px;
  background: linear-gradient(90deg, #ffd54f, #ffb300);
  color: #1a1200;
  font-size: 0.68rem;
  font-weight: 850;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.psn-banner__who p {
  margin: 0.25rem 0 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.84rem;
  font-weight: 600;
}

.psn-banner__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(5.5rem, 1fr));
  gap: 0.55rem;
  min-width: min(100%, 22rem);
}

.psn-banner__trophies {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
  width: 100%;
  margin-top: 0.15rem;
}

.psn-tstat {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.55rem 0.65rem 0.55rem 0.55rem;
  border-radius: 0.8rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  backdrop-filter: blur(8px);
  text-align: left;
}

.psn-tstat__ico {
  flex-shrink: 0;
  opacity: 0.95;
}

.psn-tstat__txt {
  min-width: 0;
}

.psn-tstat em {
  display: block;
  font-style: normal;
  font-size: 1.15rem;
  font-weight: 900;
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.psn-tstat span {
  display: block;
  margin-top: 0.12rem;
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.02em;
  opacity: 0.9;
}

.psn-sum {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  width: 100%;
}
.psn-sum__card {
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid rgb(255 255 255 / 0.1);
  background: linear-gradient(160deg, rgb(15 22 38 / 0.72), rgb(8 12 22 / 0.6));
  backdrop-filter: blur(10px);
  box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.05);
}
.psn-badge {
  display: grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  flex: none;
  border-radius: 0.75rem;
}
.psn-badge--blue {
  background: rgb(47 143 255 / 0.18);
  color: #7cc0ff;
}
.psn-badge--violet {
  background: rgb(167 139 250 / 0.18);
  color: #c4b5fd;
}
.psn-badge--teal {
  background: rgb(45 212 191 / 0.16);
  color: #5eead4;
}
.psn-big {
  display: block;
  font-style: normal;
  font-size: 1.55rem;
  font-weight: 900;
  line-height: 1.05;
  letter-spacing: -0.02em;
  color: #f8fafc;
  font-variant-numeric: tabular-nums;
}
.psn-cap {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.72rem;
  font-weight: 650;
  color: rgb(203 213 225 / 0.75);
}
/* Kupa kartı: toplam + oran çubuğu + açıklama */
.psn-tro {
  display: grid;
  gap: 0.75rem;
}
.psn-tro__head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.psn-tro__bar {
  display: flex;
  gap: 3px;
  height: 0.5rem;
  border-radius: 999px;
  overflow: hidden;
  background: rgb(255 255 255 / 0.06);
}
.psn-tro__seg {
  min-width: 4px;
  flex-basis: 0;
}
.psn-tro__seg--pt {
  background: linear-gradient(90deg, #cbd5e1, #f8fafc);
}
.psn-tro__seg--g {
  background: linear-gradient(90deg, #f59e0b, #fcd34d);
}
.psn-tro__seg--s {
  background: linear-gradient(90deg, #94a3b8, #cbd5e1);
}
.psn-tro__seg--b {
  background: linear-gradient(90deg, #b45309, #e0904a);
}
.psn-tro__legend {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 1.1rem;
}
.psn-tro__legend li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
}
.psn-tro__leg--pt .psn-tro__ico {
  color: #e2e8f0;
}
.psn-tro__leg--g .psn-tro__ico {
  color: #fbbf24;
}
.psn-tro__leg--s .psn-tro__ico {
  color: #cbd5e1;
}
.psn-tro__leg--b .psn-tro__ico {
  color: #e0904a;
}
.psn-tro__legend strong {
  font-weight: 850;
  color: #f1f5f9;
  font-variant-numeric: tabular-nums;
}
.psn-tro__legend span {
  color: rgb(203 213 225 / 0.7);
  font-weight: 600;
}
/* Sağ kart: iki büyük sayı, arada ince çizgi */
.psn-kpi {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: center;
}
.psn-kpi__item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}
.psn-kpi__item + .psn-kpi__item {
  padding-left: 1.1rem;
  border-left: 1px solid rgb(255 255 255 / 0.08);
}
@media (max-width: 640px) {
  .psn-sum {
    grid-template-columns: 1fr;
  }
  .psn-big {
    font-size: 1.3rem;
  }
}
.psn-tstat--info,
.psn-tstat--info .psn-tstat__ico {
  color: color-mix(in oklab, #6cb6ff var(--ck), #0b4f9c);
}
.psn-tstat--pt,
.psn-tstat--pt .psn-tstat__ico {
  color: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
}
.psn-tstat--g,
.psn-tstat--g .psn-tstat__ico {
  color: color-mix(in oklab, #ffd700 var(--ck), #725f02);
}
.psn-tstat--s,
.psn-tstat--s .psn-tstat__ico {
  color: color-mix(in oklab, #c0c0c0 var(--tk), #0b1220);
}
.psn-tstat--b,
.psn-tstat--b .psn-tstat__ico {
  color: color-mix(in oklab, #cd7f32 var(--ck), #8c4f05);
}

.psn-banner__stats div {
  padding: 0.65rem 0.7rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  backdrop-filter: blur(8px);
}

.psn-banner__stat-ico {
  display: block;
  margin-bottom: 0.3rem;
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  opacity: 0.9;
}

.psn-banner__stats em {
  display: block;
  font-style: normal;
  font-size: 1.2rem;
  font-weight: 900;
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  letter-spacing: -0.02em;
  line-height: 1.1;
}

.psn-banner__stats span {
  display: block;
  margin-top: 0.25rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.68rem;
  font-weight: 700;
}

@media (max-width: 720px) {
  .psn-banner__stats {
    width: 100%;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .psn-banner__stats div {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    align-content: center;
    justify-content: center;
    column-gap: 0.3rem;
    row-gap: 0.15rem;
    text-align: center;
    padding: 0.6rem 0.4rem;
  }

  .psn-banner__stat-ico {
    display: inline-block;
    margin-bottom: 0;
  }

  .psn-banner__stats em {
    display: inline-block;
    font-size: 1.05rem;
    white-space: nowrap;
  }

  .psn-banner__stats span {
    flex: 0 0 100%;
    margin-top: 0;
  }

  .psn-tstat {
    flex-direction: column;
    justify-content: center;
    gap: 0.3rem;
    padding: 0.6rem 0.25rem;
    text-align: center;
  }

  .psn-tstat__txt {
    width: 100%;
  }

  .psn-banner__av {
    width: 4.25rem;
    height: 4.25rem;
  }

  .psn-banner__who strong {
    font-size: 1.2rem;
  }
}

.psn-err {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  font-size: 0.85rem;
  font-weight: 650;
}

.psn-tabs {
  display: inline-flex;
  gap: 0.3rem;
  margin: 0.75rem 0 0.45rem;
  padding: 0.2rem;
  border-radius: 0.8rem;
  background: rgb(var(--ink) / 0.04);
}

.psn-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 0;
  border-radius: 0.6rem;
  padding: 0.4rem 0.8rem;
  background: transparent;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.psn-tabs__btn--on {
  background: rgba(0, 112, 209, 0.2) !important;
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694) !important;
}

.psn-tabs em {
  font-style: normal;
  opacity: 0.75;
}

@media (max-width: 480px) {
  .psn-tabs {
    display: flex;
    width: 100%;
  }
  .psn-tabs button {
    flex: 1 1 0;
    justify-content: center;
    gap: 0.3rem;
    padding: 0.45rem 0.35rem;
    font-size: 0.78rem;
    white-space: nowrap;
  }
}

.psn-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
  margin: 0 0 0.55rem;
}

.psn-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.42rem 0.8rem;
  border-radius: 999px;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: color-mix(in srgb, rgba(15, 23, 42, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.76rem;
  font-weight: 750;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
  opacity: 0.88;
  transition:
    transform 0.12s ease,
    background 0.12s ease,
    border-color 0.12s ease,
    box-shadow 0.12s ease,
    color 0.12s ease,
    opacity 0.12s ease;
}

.psn-chip:hover {
  transform: translateY(-1px);
  opacity: 1;
  border-color: rgba(148, 163, 184, 0.45);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.psn-chip--hours:not(.psn-chip--on) {
  border-color: rgba(251, 191, 36, 0.22);
  color: color-mix(in oklab, #d6b56a var(--ck), #785c09);
}

.psn-chip--on {
  opacity: 1;
  border-color: #0070d1;
  background: linear-gradient(180deg, #0b7ad8 0%, #005bab 100%);
  color: #fff;
  box-shadow:
    0 0 0 2px rgba(102, 192, 244, 0.45),
    0 8px 18px rgba(0, 112, 209, 0.35);
}

.psn-chip--hours.psn-chip--on {
  border-color: #f59e0b;
  background: linear-gradient(180deg, #fbbf24 0%, #d97706 100%);
  color: #1c1406;
  box-shadow:
    0 0 0 2px rgba(251, 191, 36, 0.45),
    0 8px 18px rgba(245, 158, 11, 0.32);
}

.psn-chip--clear {
  border-color: rgba(248, 113, 113, 0.4);
  background: rgba(127, 29, 29, 0.28);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  opacity: 1;
}

.psn-chip--clear:hover {
  border-color: rgba(248, 113, 113, 0.65);
  background: rgba(153, 27, 27, 0.4);
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
}

.psn-toolbar {
  display: flex;
  align-items: stretch;
  gap: 0.55rem;
  margin-bottom: 0.9rem;
}

.psn-search {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex: 1;
  min-width: 0;
  padding: 0.55rem 0.75rem;
  border-radius: 0.8rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.psn-search input {
  flex: 1;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  outline: none;
}

.psn-sort {
  position: relative;
  flex: 0 0 auto;
}

.psn-sort__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  height: 100%;
  min-height: 2.55rem;
  min-width: 11rem;
  padding: 0 0.75rem;
  border-radius: 0.8rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.psn-sort__label {
  flex: 1;
  text-align: left;
  white-space: nowrap;
}

.psn-sort__menu {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 20;
  min-width: 100%;
  margin: 0;
  padding: 0.35rem;
  list-style: none;
  border-radius: 0.85rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.12));
  background: var(--panel-card, #0c1220);
  box-shadow: 0 12px 28px rgb(0 0 0 / calc(0.35 * var(--sh)));
}

.psn-sort__opt {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.55rem 0.65rem;
  border: 0;
  border-radius: 0.6rem;
  background: transparent;
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
  cursor: pointer;
  text-align: left;
}

.psn-sort__opt:hover {
  background: rgb(var(--ink) / 0.06);
}

.psn-sort__opt--on {
  background: rgba(0, 112, 209, 0.18);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
}

.psn-sort__check {
  margin-left: auto;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

@media (max-width: 640px) {
  .psn-toolbar {
    flex-direction: column;
  }

  .psn-sort__btn {
    width: 100%;
  }
}

.psn-loading {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.psn-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 0.75rem;
  align-items: stretch;
}

.psn-grid > li {
  display: flex;
  min-height: 0;
}

.psn-empty {
  grid-column: 1 / -1;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.88rem;
}

.psn-card {
  display: flex;
  align-items: stretch;
  gap: 0.75rem;
  width: 100%;
  height: 100%;
  min-height: 7.25rem;
  padding: 0;
  overflow: hidden;
  border-radius: 0.9rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  color: inherit;
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.psn-card:not(.psn-card--static):hover {
  border-color: rgba(0, 112, 209, 0.45);
  transform: translateY(-1px);
}

.psn-card__media {
  position: relative;
  isolation: isolate;
  width: 5rem;
  flex: 0 0 5rem;
  align-self: stretch;
  overflow: hidden;
  background: color-mix(in srgb, #05080c var(--dk), #fff);
  line-height: 0;
}

.psn-card__img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  border: 0;
  object-fit: cover;
  object-position: center 18%;
}

/* Başarım listesi: kartlar daha yüksek (ilerleme çubuğu var) → 3 sütun + 3:4 kapak oranı */
.psn-grid--trophies {
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
}

.psn-grid--trophies .psn-card__media {
  width: 6.5rem;
  flex: 0 0 6.5rem;
}
.psn-card__media--wide {
  background: color-mix(in srgb, #05080c var(--dk), #fff);
}

@media (max-width: 640px) {
  .psn-card__media {
    width: 7rem;
    flex-basis: 7rem;
  }
  .psn-grid--trophies .psn-card__media {
    width: 7rem;
    flex: 0 0 7rem;
  }
}

.psn-card__img--bleed {
  inset: -22%;
  width: auto;
  height: auto;
  min-width: 144%;
  min-height: 144%;
  object-fit: cover;
  object-position: center;
  filter: blur(14px) brightness(0.4) saturate(1.05);
  z-index: 0;
}

.psn-card__img--fg {
  inset: auto;
  top: 50%;
  left: 50%;
  width: 88%;
  height: auto;
  max-height: 58%;
  object-fit: contain;
  object-position: center;
  transform: translate(-50%, -50%);
  border-radius: 6px;
  box-shadow:
    0 8px 20px rgb(0 0 0 / calc(0.5 * var(--sh))),
    0 0 0 1px rgb(var(--ink) / 0.08);
  filter: brightness(0.95) contrast(1.04);
  z-index: 1;
}

.psn-card__ph {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(0, 112, 209, 0.12);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}

.psn-card__body {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  flex: 1;
  padding: 0.7rem 0.75rem 0.7rem 0;
}

.psn-card__body strong {
  display: block;
  font-size: 0.88rem;
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.psn-card__body span,
.psn-card__body small {
  display: block;
  margin-top: 0.2rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.72rem;
}

.psn-card__hours-slot {
  display: flex;
  align-items: center;
  min-height: 1.95rem;
  margin-top: 0.28rem;
}

.psn-hours-chip {
  display: inline-flex !important;
  align-items: center;
  gap: 0.28rem;
  width: fit-content;
  margin-top: 0 !important;
  min-height: 1.55rem;
  padding: 0.15rem 0.55rem 0.15rem 0.4rem;
  border-radius: 999px;
  border: 1px solid rgba(126, 200, 255, 0.35);
  background: rgba(0, 112, 209, 0.16);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694) !important;
  font-size: 0.72rem !important;
  font-weight: 750;
}

.psn-card__bar {
  margin-top: 0.45rem;
  height: 0.28rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.psn-card__bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #0070d1, #66c0f4);
}
</style>
