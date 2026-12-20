<script setup lang="ts">
import { sharedFetch } from "~/utils/common/sharedFetch";
import { usePlatformYearHours } from "~/composables/platforms/usePlatformYearHours";
import { doc, getDoc, getDocs } from "firebase/firestore";
import { toPng } from "html-to-image";
import * as Sentry from "@sentry/nuxt";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import { useSteamHub } from "~/composables/platforms/useSteamHub";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { resolveGameCardImage } from "~/composables/data/handleData";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import { getGameTimestampMs } from "~/utils/games/gameYear";
import { resolveMonthlyGameGoal } from "~/utils/games/monthlyGoal";
import {
  calendarYearBounds,
  epicYearAchievements,
  epicYearTouch,
  hoursPct,
  nintendoYearTouch,
  pickPlatformYearLeader,
  psnYearTouch,
  steamYearTouch,
  xboxYearTouch,
  type PlatformYearLeader,
  type PlatformYearSlice,
} from "~/utils/platforms/platformYearTouch";
import {
  emptyYearTrophies,
  scoreCombinedYear,
  type YearTrophyCounts,
} from "~/utils/platforms/psnYearScore";
import { persistPlayerCardScore } from "~/utils/ranking/playerCardScore";
import { RANK_VERSION } from "~/utils/ranking/rankScore";
import {
  parseReleaseDate,
  resolveGameReleaseIso,
} from "~/utils/games/upcomingGames";
import PanelPlayerTradingCard from "~/components/panel/PanelPlayerTradingCard.vue";
import { useXboxAuth } from "~/composables/platforms/useXboxAuth";
import { usePlatformImport } from "~/composables/platforms/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const { $firestore, $auth } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const { displayName, yearlyGameGoal, avatarSrc } = useUserProfile();
const { steamId, steamLinked, loadOwnedGames } = useSteamHub();
const { linked: psnLinked, authBody, persistRefreshed } = usePsnAuth();
const {
  linked: xboxLinked,
  authBody: xboxAuthBody,
  persistRefreshed: persistXboxRefreshed,
} = useXboxAuth();

const epicImp = usePlatformImport("epic");
const nintendoImp = usePlatformImport("nintendo");
const epicLinked = computed(
  () =>
    epicImp.games.value.length > 0 ||
    !!epicImp.connection.value ||
    !!epicImp.status.value?.connection
);
const nintendoLinked = computed(
  () =>
    nintendoImp.games.value.length > 0 ||
    !!nintendoImp.connection.value ||
    !!nintendoImp.status.value?.connection
);

const period = ref<"week" | "month">("week");
const loading = ref(true);
const sharing = ref(false);
/** Ekrandaki küçük önizleme */
const previewRef = ref<HTMLElement | null>(null);
/** Dışa aktarım için sabit boy poster (offscreen) */
const exportRef = ref<HTMLElement | null>(null);

const completedInPeriod = ref(0);
const yearDone = ref(0);
const monthDone = ref(0);
const radarSoon = ref(0);
const hoursApprox = ref(0);
const covers = ref<string[]>([]);

const emptySlice = (): PlatformYearSlice => ({
  hoursApprox: 0,
  gamesTouched: 0,
});
const platformYear = ref(new Date().getFullYear());
const steamYear = ref<PlatformYearSlice>(emptySlice());
const psnYear = ref<PlatformYearSlice>(emptySlice());
const xboxYear = ref<PlatformYearSlice>(emptySlice());
const epicYear = ref<PlatformYearSlice>(emptySlice());
const nintendoYear = ref<PlatformYearSlice>(emptySlice());
const yearCardEpicAch = ref({ unlocked: 0, platinums: 0 });
const yearCardSteamAch = ref({ unlocked: 0, platinums: 0 });
/** Tüm zamanlar platin (Steam %100 / PSN platin / Epic %100) — Keşfet sıralaması */
const lifetimePlat = ref({ psn: 0, steam: 0, epic: 0 });
const platformYearLoading = ref(false);

const platformLeader = computed<PlatformYearLeader>(() =>
  pickPlatformYearLeader({
    steam: steamYear.value,
    psn: psnYear.value,
    xbox: xboxYear.value,
    epic: epicYear.value,
    nintendo: nintendoYear.value,
  })
);

const showPlatformYear = computed(
  () =>
    steamLinked.value ||
    psnLinked.value ||
    xboxLinked.value ||
    epicLinked.value ||
    nintendoLinked.value ||
    steamYear.value.gamesTouched > 0 ||
    psnYear.value.gamesTouched > 0 ||
    xboxYear.value.gamesTouched > 0 ||
    epicYear.value.gamesTouched > 0 ||
    nintendoYear.value.gamesTouched > 0
);

const platformLeaderLabel = computed(() => {
  const L = platformLeader.value;
  if (L === "steam") return "Steam";
  if (L === "psn") return "PlayStation";
  if (L === "xbox") return "Xbox";
  if (L === "epic") return "Epic";
  if (L === "nintendo") return "Nintendo";
  if (L === "tie") return tx("panel.summary.platformYearTie");
  if (
    steamLinked.value ||
    psnLinked.value ||
    xboxLinked.value ||
    epicLinked.value ||
    nintendoLinked.value
  ) {
    return tx("panel.summary.platformYearPrivacyHint");
  }
  return tx("panel.summary.platformYearNone");
});

const platformLeaderIcon = computed(() => {
  const L = platformLeader.value;
  if (L === "steam") return "mdi-steam";
  if (L === "psn") return "mdi-sony-playstation";
  if (L === "xbox") return "mdi-microsoft-xbox";
  if (L === "epic") return EPIC_GAMES_ICON;
  if (L === "nintendo") return "mdi-nintendo-switch";
  if (L === "tie") return "mdi-scale-balance";
  return "mdi-gamepad";
});

const platformHoursTotal = computed(
  () =>
    steamYear.value.hoursApprox +
    psnYear.value.hoursApprox +
    xboxYear.value.hoursApprox +
    epicYear.value.hoursApprox +
    nintendoYear.value.hoursApprox
);

/**
 * Bu yılın 5 platform saat toplamı → PanelGoalsStreak "Bu yıl platform saati" kartı
 * aynı sayıyı gösterir (ayrı Steam/PSN isteği atmaz).
 */
const platformYearLoadedOnce = ref(false);
const sharedYearHours = usePlatformYearHours();
watchEffect(() => {
  sharedYearHours.value = {
    loading: platformYearLoading.value || !platformYearLoadedOnce.value,
    total: platformHoursTotal.value,
    linked:
      steamLinked.value ||
      psnLinked.value ||
      xboxLinked.value ||
      epicLinked.value ||
      nintendoLinked.value,
  };
});

const activePlatCount = computed(() => {
  let n = 0;
  if (steamLinked.value || steamYear.value.hoursApprox || steamYear.value.gamesTouched)
    n += 1;
  if (psnLinked.value || psnYear.value.hoursApprox || psnYear.value.gamesTouched)
    n += 1;
  if (xboxLinked.value || xboxYear.value.hoursApprox || xboxYear.value.gamesTouched)
    n += 1;
  if (epicLinked.value || epicYear.value.hoursApprox || epicYear.value.gamesTouched)
    n += 1;
  if (
    nintendoLinked.value ||
    nintendoYear.value.hoursApprox ||
    nintendoYear.value.gamesTouched
  )
    n += 1;
  return Math.max(1, n);
});

const steamHoursPct = computed(() =>
  hoursPct(steamYear.value.hoursApprox, platformHoursTotal.value, activePlatCount.value)
);
const psnHoursPct = computed(() =>
  hoursPct(psnYear.value.hoursApprox, platformHoursTotal.value, activePlatCount.value)
);
const xboxHoursPct = computed(() =>
  hoursPct(xboxYear.value.hoursApprox, platformHoursTotal.value, activePlatCount.value)
);
const epicHoursPct = computed(() =>
  hoursPct(epicYear.value.hoursApprox, platformHoursTotal.value, activePlatCount.value)
);
const nintendoHoursPct = computed(() =>
  hoursPct(
    nintendoYear.value.hoursApprox,
    platformHoursTotal.value,
    activePlatCount.value
  )
);

async function loadPlatformYear() {
  platformYear.value = new Date().getFullYear();
  platformYearLoading.value = true;
  steamYear.value = emptySlice();
  psnYear.value = emptySlice();
  xboxYear.value = emptySlice();
  epicYear.value = emptySlice();
  nintendoYear.value = emptySlice();
  yearCardEpicAch.value = { unlocked: 0, platinums: 0 };
  try {
    const tasks: Promise<void>[] = [];

    if (steamLinked.value) {
      tasks.push(
        (async () => {
          try {
            const data = await loadOwnedGames();
            let slice = steamYearTouch(
              data?.games || [],
              platformYear.value
            );
            // lastPlayed hep 0 ise recently-played ile tamamla
            if (
              slice.gamesTouched === 0 &&
              (data?.games || []).some(
                (g: { playtimeForeverMin?: number }) =>
                  Number(g.playtimeForeverMin || 0) > 0
              )
            ) {
              try {
                const recent = await $fetch<{
                  success?: boolean;
                  data?: {
                    games?: Array<{
                      appId?: number;
                      playtimeForeverMin?: number;
                    }>;
                  };
                }>("/api/steam/recently-played", {
                  query: { steamId: steamId.value },
                });
                const byId = new Map(
                  (data?.games || []).map((g: any) => [Number(g.appId), g])
                );
                const merged = (recent?.data?.games || [])
                  .map((r) => {
                    const full = byId.get(Number(r.appId || 0));
                    return {
                      playtimeForeverMin: Number(
                        full?.playtimeForeverMin ||
                          r.playtimeForeverMin ||
                          0
                      ),
                      playtime2WeeksMin: 1,
                      lastPlayed: 0,
                    };
                  })
                  .filter((g) => g.playtimeForeverMin > 0);
                if (merged.length) {
                  slice = steamYearTouch(merged, platformYear.value);
                }
              } catch (e) {
                Sentry.captureException(e, {
                  tags: { feature: "platform-year-steam-recent" },
                });
              }
            }
            steamYear.value = slice;
          } catch (e) {
            Sentry.captureException(e, {
              tags: { feature: "platform-year-steam" },
            });
            steamYear.value = emptySlice();
          }
        })()
      );
    }

    if (psnLinked.value && authBody().accessToken) {
      tasks.push(
        (async () => {
          try {
            const res = await sharedFetch<{
              success: boolean;
              data?: {
                titles?: Array<{
                  playDuration?: string | null;
                  lastPlayedDateTime?: string | null;
                }>;
              };
              refreshedToken?: any;
            }>("/api/psn/played", {
              method: "POST",
              body: { ...authBody(), limit: 200 },
            });
            await persistRefreshed(res.refreshedToken);
            psnYear.value = psnYearTouch(
              res.data?.titles || [],
              platformYear.value
            );
          } catch (e) {
            Sentry.captureException(e, {
              tags: { feature: "platform-year-psn" },
            });
            psnYear.value = emptySlice();
          }
        })()
      );
    }

    if (xboxLinked.value && xboxAuthBody().accessToken) {
      tasks.push(
        (async () => {
          try {
            const res = await sharedFetch<{
              titles?: Array<{
                minutesPlayed?: number | null;
                lastPlayed?: string | null;
              }>;
              refreshed?: {
                accessToken: string;
                refreshToken: string | null;
                expiresAt: number;
              } | null;
            }>("/api/xbox/titles", {
              method: "POST",
              // Panel kartlarıyla aynı gövde → tek istek paylaşılır
              body: { ...xboxAuthBody(), maxItems: 100 },
            });
            await persistXboxRefreshed(res.refreshed || null);
            xboxYear.value = xboxYearTouch(
              res.titles || [],
              platformYear.value
            );
          } catch (e) {
            Sentry.captureException(e, {
              tags: { feature: "platform-year-xbox" },
            });
            xboxYear.value = emptySlice();
          }
        })()
      );
    }

    tasks.push(
      (async () => {
        try {
          await Promise.all([epicImp.load(), epicImp.loadStatus({ shared: true })]);
          epicYear.value = epicYearTouch(
            epicImp.games.value,
            platformYear.value
          );
          const ach = epicYearAchievements(
            epicImp.games.value,
            platformYear.value
          );
          yearCardEpicAch.value = {
            unlocked: ach.unlocked,
            platinums: ach.platinums,
          };
          lifetimePlat.value = {
            ...lifetimePlat.value,
            epic: ach.lifetimePlatinums,
          };
        } catch (e) {
          Sentry.captureException(e, {
            tags: { feature: "platform-year-epic" },
          });
          epicYear.value = emptySlice();
          yearCardEpicAch.value = { unlocked: 0, platinums: 0 };
        }
      })()
    );

    tasks.push(
      (async () => {
        try {
          await Promise.all([nintendoImp.load(), nintendoImp.loadStatus({ shared: true })]);
          nintendoYear.value = nintendoYearTouch(
            nintendoImp.games.value,
            platformYear.value
          );
        } catch (e) {
          Sentry.captureException(e, {
            tags: { feature: "platform-year-nintendo" },
          });
          nintendoYear.value = emptySlice();
        }
      })()
    );

    await Promise.all(tasks);
  } finally {
    platformYearLoading.value = false;
    platformYearLoadedOnce.value = true;
  }
}

const monthlyGoal = computed(() =>
  resolveMonthlyGameGoal(_store.user?.monthlyGameGoal)
);

const yearPct = computed(() => {
  const g = Number(yearlyGameGoal.value) || 1;
  return Math.min(100, Math.round((yearDone.value / g) * 100));
});

const monthPct = computed(() => {
  const g = monthlyGoal.value || 1;
  return Math.min(100, Math.round((monthDone.value / g) * 100));
});

const periodLabel = computed(() =>
  period.value === "week"
    ? tx("panel.summary.weekLabel")
    : tx("panel.summary.monthLabel")
);

const heroCover = computed(() => covers.value[0] || "");

function proxiedCover(url: string) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (u.startsWith("/") || u.startsWith("data:")) return u;
  try {
    const host = new URL(u).hostname;
    if (
      host === "media.rawg.io" ||
      host === "images.igdb.com" ||
      host === "img.igdb.com"
    ) {
      return `/api/img-proxy?url=${encodeURIComponent(u)}`;
    }
  } catch {
    /* ignore */
  }
  return u;
}

const exportCovers = computed(() =>
  covers.value.slice(0, 4).map(proxiedCover).filter(Boolean)
);

function startOfPeriod(kind: "week" | "month") {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (kind === "month") {
    d.setDate(1);
    return d;
  }
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return d;
}

async function load() {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const [completed, yearList, radar] = await Promise.all([
      getDocs(gamesCollection($firestore, uid, "completed_games")),
      getDocs(gamesCollection($firestore, uid, "target_2026_games")),
      getDocs(gamesCollection($firestore, uid, "upcoming_games")),
    ]);

    const completedRows = completed.docs.map((d) => d.data());
    yearDone.value = yearList.size;

    const periodStart = startOfPeriod(period.value).getTime();
    const monthStart = startOfPeriod("month").getTime();
    const inPeriod = completedRows.filter((g) => {
      const ms = getGameTimestampMs(g);
      return ms != null && ms >= periodStart;
    });
    completedInPeriod.value = inPeriod.length;
    monthDone.value = completedRows.filter((g) => {
      const ms = getGameTimestampMs(g);
      return ms != null && ms >= monthStart;
    }).length;

    // Period boşsa son bitenlerden kapak al (poster boş kalmasın)
    const coverSource =
      inPeriod.length > 0
        ? inPeriod
        : [...completedRows].sort(
            (a, b) => (getGameTimestampMs(b) ?? 0) - (getGameTimestampMs(a) ?? 0)
          );
    covers.value = coverSource
      .slice(0, 4)
      .map((g) => resolveGameCardImage(g))
      .filter(Boolean);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const in14 = new Date(today);
    in14.setDate(in14.getDate() + 14);
    radarSoon.value = radar.docs.filter((d) => {
      const iso = resolveGameReleaseIso(d.data());
      if (!iso) return false;
      const t = parseReleaseDate(iso).getTime();
      if (!Number.isFinite(t)) return false;
      return t >= today.getTime() && t <= in14.getTime();
    }).length;

    hoursApprox.value = Math.round(
      inPeriod.reduce((sum, g) => sum + (Number(g.playtime) || 0), 0)
    );
  } finally {
    loading.value = false;
  }
}

watch(
  () => [_store.user?.uid, period.value] as const,
  () => load(),
  { immediate: true }
);

watch(
  () =>
    [
      _store.user?.uid,
      steamLinked.value,
      psnLinked.value,
      xboxLinked.value,
      epicLinked.value,
      nintendoLinked.value,
      String(_store.user?.psnAccessToken || ""),
      String(_store.user?.xboxAccessToken || ""),
    ] as const,
  () => loadPlatformYear(),
  { immediate: true }
);

const yearCardBuilding = ref(false);
const yearCardScanProgress = ref("");
const yearCardScanDone = ref(0);
const yearCardScanTotal = ref(0);
const yearCardProgress = ref(0);
const yearCardEtaSec = ref(0);
const yearCardExportRef = ref<HTMLElement | null>(null);
const yearCardCoverDataUrl = ref("");
const yearCardAvatarDataUrl = ref("");
const yearCardTrophies = ref<YearTrophyCounts>(emptyYearTrophies());
/** Steam: bu yıl unlock + %100 tamamlanan oyun (kartta “platin”) */
const YEAR_CARD_RENDER_MS = 3500;
const YEAR_CARD_TITLE_MS = 1100;
const YEAR_CARD_WORKERS = 3;

let yearCardStartedAt = 0;
let yearCardEtaTimer: ReturnType<typeof setInterval> | null = null;
let yearCardProgressTimer: ReturnType<typeof setInterval> | null = null;

function clearYearCardTimers() {
  if (yearCardEtaTimer) {
    clearInterval(yearCardEtaTimer);
    yearCardEtaTimer = null;
  }
  if (yearCardProgressTimer) {
    clearInterval(yearCardProgressTimer);
    yearCardProgressTimer = null;
  }
}

function estimateYearCardMs(titleCount: number) {
  const scanMs =
    titleCount > 0
      ? Math.ceil(titleCount / YEAR_CARD_WORKERS) * YEAR_CARD_TITLE_MS
      : 0;
  return scanMs + YEAR_CARD_RENDER_MS + (psnLinked.value ? 1800 : 800);
}

function refreshYearCardEta(forcedTotalMs?: number) {
  const elapsed = Date.now() - yearCardStartedAt;
  const pct = Math.max(0.02, yearCardProgress.value / 100);
  const totalMs =
    forcedTotalMs ??
    Math.max(estimateYearCardMs(yearCardScanTotal.value), elapsed / pct);
  const left = Math.ceil((totalMs - elapsed) / 1000);
  yearCardEtaSec.value = Math.max(yearCardBuilding.value ? 1 : 0, left);
}

function startYearCardProgress(titleHint = 0) {
  clearYearCardTimers();
  yearCardStartedAt = Date.now();
  yearCardProgress.value = 2;
  yearCardScanDone.value = 0;
  yearCardScanTotal.value = titleHint;
  yearCardEtaSec.value = Math.max(
    3,
    Math.ceil(estimateYearCardMs(titleHint || (psnLinked.value ? 20 : 0)) / 1000)
  );
  yearCardEtaTimer = setInterval(() => refreshYearCardEta(), 400);
}

function setYearCardScanProgress(done: number, total: number) {
  yearCardScanDone.value = done;
  yearCardScanTotal.value = total;
  yearCardScanProgress.value = `${done}/${total}`;
  // Scan = ~78% of the bar
  const scanPct = total > 0 ? (done / total) * 78 : 8;
  yearCardProgress.value = Math.min(78, Math.max(yearCardProgress.value, scanPct));
  refreshYearCardEta(estimateYearCardMs(total));
}

function beginYearCardRenderProgress() {
  yearCardScanProgress.value = "";
  const from = Math.max(yearCardProgress.value, 78);
  yearCardProgress.value = from;
  const started = Date.now();
  if (yearCardProgressTimer) {
    clearInterval(yearCardProgressTimer);
    yearCardProgressTimer = null;
  }
  yearCardProgressTimer = setInterval(() => {
    const t = Math.min(1, (Date.now() - started) / YEAR_CARD_RENDER_MS);
    yearCardProgress.value = Math.min(96, from + (96 - from) * t);
    refreshYearCardEta();
  }, 120);
}

function finishYearCardProgress() {
  clearYearCardTimers();
  yearCardProgress.value = 100;
  yearCardEtaSec.value = 0;
}

const yearCardYear = computed(() => platformYear.value);
const yearCardHoursTotal = computed(
  () =>
    steamYear.value.hoursApprox +
    psnYear.value.hoursApprox +
    xboxYear.value.hoursApprox +
    epicYear.value.hoursApprox +
    nintendoYear.value.hoursApprox
);
const yearCardGamesTotal = computed(
  () =>
    steamYear.value.gamesTouched +
    psnYear.value.gamesTouched +
    xboxYear.value.gamesTouched +
    epicYear.value.gamesTouched +
    nintendoYear.value.gamesTouched
);
const yearCardTrophyTotal = computed(
  () =>
    yearCardTrophies.value.bronze +
    yearCardTrophies.value.silver +
    yearCardTrophies.value.gold +
    yearCardTrophies.value.platinum
);
/** Skor: PSN + Steam + Epic unlock / %100 */
const yearCardScoreTrophies = computed((): YearTrophyCounts => ({
  bronze:
    yearCardTrophies.value.bronze +
    yearCardSteamAch.value.unlocked +
    yearCardEpicAch.value.unlocked,
  silver: yearCardTrophies.value.silver,
  gold: yearCardTrophies.value.gold,
  platinum:
    yearCardTrophies.value.platinum +
    yearCardSteamAch.value.platinums +
    yearCardEpicAch.value.platinums,
}));
const yearCardScore = computed(() =>
  scoreCombinedYear({
    steamHours: steamYear.value.hoursApprox,
    steamGames: steamYear.value.gamesTouched,
    psnHours: psnYear.value.hoursApprox,
    psnGames: psnYear.value.gamesTouched,
    xboxHours: xboxYear.value.hoursApprox,
    xboxGames: xboxYear.value.gamesTouched,
    epicHours: epicYear.value.hoursApprox,
    epicGames: epicYear.value.gamesTouched,
    nintendoHours: nintendoYear.value.hoursApprox,
    nintendoGames: nintendoYear.value.gamesTouched,
    trophies: yearCardScoreTrophies.value,
  })
);
const yearCardGradeLabel = computed(() => {
  const g = yearCardScore.value.grade;
  if (g === "S") return tx("panel.psn.cardGradeS");
  if (g === "A") return tx("panel.psn.cardGradeA");
  if (g === "B") return tx("panel.psn.cardGradeB");
  if (g === "C") return tx("panel.psn.cardGradeC");
  return tx("panel.psn.cardGradeD");
});

/** Özet kartında baskın platform (logo + renk) */
const yearCardPlatform = computed<
  "steam" | "psn" | "xbox" | "epic" | "nintendo"
>(() => {
  const L = platformLeader.value;
  if (L === "nintendo" && nintendoLinked.value) return "nintendo";
  if (L === "epic" && epicLinked.value) return "epic";
  if (L === "xbox" && xboxLinked.value) return "xbox";
  if (L === "psn" && psnLinked.value) return "psn";
  if (L === "steam" && steamLinked.value) return "steam";
  if (steamLinked.value) return "steam";
  if (psnLinked.value) return "psn";
  if (xboxLinked.value) return "xbox";
  if (epicLinked.value) return "epic";
  if (nintendoLinked.value) return "nintendo";
  return "steam";
});

const yearCardTradingStats = computed(() => {
  const plats =
    yearCardTrophies.value.platinum +
    yearCardSteamAch.value.platinums +
    yearCardEpicAch.value.platinums;
  const ach =
    yearCardSteamAch.value.unlocked +
    yearCardEpicAch.value.unlocked +
    yearCardTrophyTotal.value;
  const stats = [
    { code: "HRS", value: yearCardHoursTotal.value },
    { code: "GMS", value: yearCardGamesTotal.value },
    { code: "ACH", value: ach },
    { code: "PLT", value: plats },
    { code: "STM", value: steamYear.value.hoursApprox },
    { code: "PSN", value: psnYear.value.hoursApprox },
  ];
  if (xboxLinked.value || xboxYear.value.hoursApprox > 0) {
    stats.push({ code: "XBX", value: xboxYear.value.hoursApprox });
  }
  if (epicLinked.value || epicYear.value.hoursApprox > 0) {
    stats.push({ code: "EPC", value: epicYear.value.hoursApprox });
  }
  if (nintendoLinked.value || nintendoYear.value.hoursApprox > 0) {
    stats.push({ code: "NSW", value: nintendoYear.value.hoursApprox });
  }
  return stats;
});

const yearCardTagLine = computed(() => {
  if (yearCardPlatform.value === "xbox") return tx("panel.xbox.cardTag");
  if (yearCardPlatform.value === "psn") return tx("panel.psn.cardTag");
  if (yearCardPlatform.value === "epic") return tx("panel.epic.cardTag");
  if (yearCardPlatform.value === "nintendo") return tx("panel.nintendo.cardTag");
  return tx("panel.steam.cardTag");
});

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

/**
 * silent=true: ilerleme/ortak durum değişmez, sonuç döner (arka plan puan hesabı).
 * failed: başarısız oyun isteği sayısı (kısmi sonuç ayrımı için).
 */
async function scanSteamYearAchievementsForCard(silent = false) {
  const result = { unlocked: 0, platinums: 0, failed: 0 };
  if (!silent) yearCardSteamAch.value = { unlocked: 0, platinums: 0 };
  if (!steamLinked.value || !steamId.value) return result;

  const data = await loadOwnedGames();
  const games = data?.games || [];
  const { startSec, endSec } = calendarYearBounds(yearCardYear.value);
  const candidates = [...games]
    .filter((g) => {
      const lp = Number(g.lastPlayed || 0);
      return lp >= startSec && lp < endSec;
    })
    .sort(
      (a, b) =>
        Number(b.playtimeForeverMin || 0) - Number(a.playtimeForeverMin || 0)
    )
    .slice(0, 28);

  // Sıralama için tüm zamanların %100 oyunları (platin): bu yıl oynanmayanlar da dahil
  const picked = new Set(candidates.map((g) => g.appId));
  const lifeOnly = [...games]
    .filter(
      (g) =>
        !picked.has(g.appId) && Number(g.playtimeForeverMin || 0) >= 120
    )
    .sort(
      (a, b) =>
        Number(b.playtimeForeverMin || 0) - Number(a.playtimeForeverMin || 0)
    )
    .slice(0, 32);

  if (!candidates.length && !lifeOnly.length) return result;

  let unlocked = 0;
  let platinums = 0;
  let lifePlatinums = 0;
  let failed = 0;
  let done = 0;
  const total = candidates.length + lifeOnly.length;
  if (!silent) setYearCardScanProgress(0, total);
  const queue: Array<{ g: (typeof games)[number]; life: boolean }> = [
    ...candidates.map((g) => ({ g, life: false })),
    ...lifeOnly.map((g) => ({ g, life: true })),
  ];

  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      if (!item) return;
      const { g, life } = item;
      try {
        const res = await $fetch<{
          success: boolean;
          data?: {
            unlockedThisYear?: number;
            isComplete?: boolean;
            lastUnlockThisYear?: number;
          } | null;
        }>("/api/steam/player-achievements", {
          query: {
            steamId: steamId.value,
            appId: g.appId,
            summary: "1",
            year: yearCardYear.value,
          },
        });
        if (res?.success && res.data) {
          if (res.data.isComplete) lifePlatinums += 1;
          if (!life) {
            unlocked += Number(res.data.unlockedThisYear || 0);
            if (
              res.data.isComplete &&
              Number(res.data.lastUnlockThisYear || 0) >= startSec
            ) {
              platinums += 1;
            }
          }
        }
      } catch {
        failed += 1;
      } finally {
        done += 1;
        if (!silent) setYearCardScanProgress(done, total);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(YEAR_CARD_WORKERS, total) }, () => worker())
  );
  if (!silent) yearCardSteamAch.value = { unlocked, platinums };
  lifetimePlat.value.steam = Math.max(lifePlatinums, platinums);
  return { unlocked, platinums, failed };
}

async function scanPsnYearTrophiesForCard(silent = false) {
  const failedRef = { n: 0 };
  if (!psnLinked.value || !authBody().accessToken) {
    if (!silent) yearCardTrophies.value = emptyYearTrophies();
    return { counts: emptyYearTrophies(), failed: 0 };
  }
  const { startMs, endMs } = calendarYearBounds(yearCardYear.value);
  const titlesRes = await $fetch<{
    success: boolean;
    data?: {
      titles?: Array<{
        npCommunicationId: string;
        npServiceName: string;
        lastUpdatedDateTime?: string | null;
        earnedTrophies?: { platinum?: number };
      }>;
    };
    refreshedToken?: any;
  }>("/api/psn/titles", {
    method: "POST",
    body: { ...authBody(), limit: 200 },
  });
  await persistRefreshed(titlesRes.refreshedToken);
  lifetimePlat.value.psn = (titlesRes.data?.titles || []).reduce(
    (s, t) => s + Number(t.earnedTrophies?.platinum || 0),
    0
  );
  const candidates = [...(titlesRes.data?.titles || [])]
    .filter((t) => {
      if (!t.lastUpdatedDateTime) return false;
      const ms = new Date(t.lastUpdatedDateTime).getTime();
      return Number.isFinite(ms) && ms >= startMs && ms < endMs;
    })
    .slice(0, 28);

  const counts = emptyYearTrophies();
  if (!candidates.length) {
    if (!silent) {
      yearCardTrophies.value = counts;
      setYearCardScanProgress(0, 0);
    }
    return { counts, failed: 0 };
  }

  let done = 0;
  const total = candidates.length;
  if (!silent) setYearCardScanProgress(0, total);
  const queue = [...candidates];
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
        failedRef.n += 1;
      } finally {
        done += 1;
        if (!silent) setYearCardScanProgress(done, total);
      }
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(YEAR_CARD_WORKERS, total) }, () => worker())
  );
  if (!silent) yearCardTrophies.value = { ...counts };
  return { counts: { ...counts }, failed: failedRef.n };
}

/**
 * Sıralama v4 (tüm zamanlar) sunucuda hesaplanır: /api/rank/me cron ile aynı
 * kodu bu oyuncu için çalıştırır. Eskiden tarayıcı 80 Steam oyunu + PSN/Xbox
 * listeleri için 50+ istek atıyordu. true → puan tam veriyle hesaplandı ya da
 * zaten güncel; false → eksik veri / hata (sonra tekrar denenir).
 */
async function requestServerRank(): Promise<boolean> {
  const token = await $auth?.currentUser?.getIdToken?.().catch(() => null);
  if (!token) return false;
  try {
    const res = await $fetch<{ ok?: boolean; incomplete?: boolean }>(
      "/api/rank/me",
      { method: "POST", headers: { Authorization: `Bearer ${token}` } }
    );
    return !!res?.ok && !res.incomplete;
  } catch (e) {
    Sentry.captureException(e, { tags: { feature: "rank-server" } });
    return false;
  }
}

/**
 * Keşfet "En İyi Oyuncular" puanını (v4, tüm zamanlar) arka planda, kullanıcıya hiçbir şey
 * göstermeden hesaplayıp profile yazar. Tüm zamanlar verisi büyüdüğü için günde en fazla
 * bir kez yenilenir; eksik taramada yazmaz (günde en fazla 3 deneme).
 * force: kart elle oluşturuldu → günlük sınırı yok say.
 */
const RANK_REFRESH_MS = 24 * 60 * 60 * 1000;
let autoRankRunning = false;
async function autoComputeRankOnce(force = false) {
  if (autoRankRunning || platformYearLoading.value || yearCardBuilding.value) return;
  const uid = String(_store.user?.uid || "").trim();
  if (!uid || !$firestore) return;
  if (
    !(
      steamLinked.value ||
      psnLinked.value ||
      xboxLinked.value ||
      epicLinked.value ||
      nintendoLinked.value
    )
  )
    return;

  const day = new Date().toISOString().slice(0, 10);
  const triesKey = `npmrun:autoRank:v${RANK_VERSION}:${uid}:${day}:tries`;
  try {
    if (!force && Number(localStorage.getItem(triesKey) || 0) >= 3) return;
  } catch {
    /* localStorage kapalıysa devam et */
  }

  autoRankRunning = true;
  try {
    const snap = await getDoc(doc($firestore as any, "registered_users", uid));
    const d = (snap.exists() ? snap.data() : {}) as Record<string, unknown>;
    const fresh =
      Number(d.playerRankVersion || 1) >= RANK_VERSION &&
      Date.now() - Number(d.playerRankUpdatedAtMs || 0) < RANK_REFRESH_MS;

    const bumpTries = () => {
      try {
        localStorage.setItem(triesKey, String(Number(localStorage.getItem(triesKey) || 0) + 1));
      } catch {
        /* yoksay */
      }
    };

    // 1) Sıralama puanı (tüm zamanlar)
    if (!fresh || force) {
      // eksik veri / hata: sunucu yazmaz, sonra tekrar denenir
      if (!(await requestServerRank())) bumpTries();
    }

    // 2) Yıllık kart notu (Keşfet rozeti / oyun arkadaşı) — yılda bir, eskisi gibi
    const year = yearCardYear.value;
    if (Number(d.playerCardYear || 0) === year && Number(d.playerCardScore) > 0) return;
    if (yearCardHoursTotal.value <= 0 && yearCardGamesTotal.value <= 0) return;
    const psn = await scanPsnYearTrophiesForCard(true);
    const steam = await scanSteamYearAchievementsForCard(true);
    if (psn.failed + steam.failed > 0) {
      bumpTries();
      return;
    }
    const score = scoreCombinedYear({
      steamHours: steamYear.value.hoursApprox,
      steamGames: steamYear.value.gamesTouched,
      psnHours: psnYear.value.hoursApprox,
      psnGames: psnYear.value.gamesTouched,
      xboxHours: xboxYear.value.hoursApprox,
      xboxGames: xboxYear.value.gamesTouched,
      epicHours: epicYear.value.hoursApprox,
      epicGames: epicYear.value.gamesTouched,
      nintendoHours: nintendoYear.value.hoursApprox,
      nintendoGames: nintendoYear.value.gamesTouched,
      trophies: {
        bronze: psn.counts.bronze + steam.unlocked + yearCardEpicAch.value.unlocked,
        silver: psn.counts.silver,
        gold: psn.counts.gold,
        platinum:
          psn.counts.platinum + steam.platinums + yearCardEpicAch.value.platinums,
      },
    });
    await persistPlayerCardScore($firestore as any, uid, {
      score: score.score,
      grade: score.grade,
      year,
      source: "combined",
    });
  } catch (e) {
    Sentry.captureException(e, { tags: { feature: "auto-rank" } });
  } finally {
    autoRankRunning = false;
  }
}

// Platform yılı verisi yüklenince (ve yeni platform bağlanınca) puanı sessizce hazırla
watch(platformYearLoading, (now, before) => {
  if (before && !now) void autoComputeRankOnce();
});

type YearCardShareMode = "download" | "x" | "whatsapp" | "instagram";

const yearCardShareMode = ref<YearCardShareMode>("download");

const yearCardModalStatus = computed(() => {
  if (yearCardScanProgress.value) {
    return tx("panel.summary.yearCardScanning").replace(
      "{p}",
      yearCardScanProgress.value
    );
  }
  if (yearCardCoverDataUrl.value || yearCardAvatarDataUrl.value) {
    return tx("panel.summary.yearCardRendering");
  }
  return tx("panel.summary.yearCardBuilding");
});

const yearCardEtaLabel = computed(() => {
  const s = yearCardEtaSec.value;
  if (s <= 0) return tx("panel.summary.yearCardEtaDone");
  return tx("panel.summary.yearCardEta").replace("{s}", String(s));
});

const yearCardProgressLabel = computed(
  () => `${Math.round(yearCardProgress.value)}%`
);

onUnmounted(() => clearYearCardTimers());

function downloadYearCardPng(dataUrl: string) {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `npmrungame-yil-${yearCardYear.value}.png`;
  a.click();
}

async function deliverYearCard(
  dataUrl: string,
  mode: YearCardShareMode
) {
  const shareText = tx("panel.home.yearCardShareText").replace(
    "{y}",
    String(yearCardYear.value)
  );
  const site = "https://npmrungame.com";

  if (mode === "download") {
    downloadYearCardPng(dataUrl);
    return;
  }

  try {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File(
      [blob],
      `npmrungame-yil-${yearCardYear.value}.png`,
      { type: "image/png" }
    );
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
    /* fall through to download + open */
  }

  downloadYearCardPng(dataUrl);

  if (mode === "x") {
    const q = new URLSearchParams({
      text: shareText,
      url: site,
    });
    window.open(
      `https://twitter.com/intent/tweet?${q.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
    return;
  }
  if (mode === "whatsapp") {
    const q = new URLSearchParams({ text: `${shareText}\n${site}` });
    window.open(
      `https://wa.me/?${q.toString()}`,
      "_blank",
      "noopener,noreferrer"
    );
    return;
  }
  if (mode === "instagram") {
    window.open(
      "https://www.instagram.com/",
      "_blank",
      "noopener,noreferrer"
    );
  }
}

async function buildYearCard(mode: YearCardShareMode = "download") {
  if (yearCardBuilding.value || sharing.value) return;
  if (!showPlatformYear.value) return;
  yearCardShareMode.value = mode;
  yearCardBuilding.value = true;
  yearCardScanProgress.value = "";
  yearCardCoverDataUrl.value = "";
  yearCardAvatarDataUrl.value = "";
  yearCardTrophies.value = emptyYearTrophies();
  yearCardSteamAch.value = { unlocked: 0, platinums: 0 };
  const scanHint =
    (psnLinked.value ? 16 : 0) + (steamLinked.value ? 16 : 0);
  startYearCardProgress(scanHint || 0);
  try {
    if (psnLinked.value) {
      yearCardScanProgress.value = "";
      await scanPsnYearTrophiesForCard();
    }
    if (steamLinked.value) {
      yearCardScanProgress.value = "";
      await scanSteamYearAchievementsForCard();
    }
    if (!psnLinked.value && !steamLinked.value && !xboxLinked.value) {
      yearCardProgress.value = Math.max(yearCardProgress.value, 30);
    }
    beginYearCardRenderProgress();
    const coverSrc = covers.value[0] || avatarSrc.value || "";
    const [cover, avatar] = await Promise.all([
      remoteToDataUrl(coverSrc),
      remoteToDataUrl(avatarSrc.value),
    ]);
    yearCardCoverDataUrl.value = cover;
    yearCardAvatarDataUrl.value = avatar || cover || "";
    await nextTick();
    const root = yearCardExportRef.value;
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
    finishYearCardProgress();
    const uid = String(_store.user?.uid || "").trim();
    if (uid && $firestore) {
      await persistPlayerCardScore($firestore as any, uid, {
        score: yearCardScore.value.score,
        grade: yearCardScore.value.grade,
        year: yearCardYear.value,
        source: "combined",
      });
    }
    await deliverYearCard(dataUrl, yearCardShareMode.value);
    // Sıralama puanı (tüm zamanlar) kartı bekletmeden arka planda tazelenir
    // (setTimeout: finally'de yearCardBuilding=false olduktan sonra çalışsın)
    setTimeout(() => void autoComputeRankOnce(true), 0);
  } catch (e) {
    console.warn("[summary] year card failed", e);
    Sentry.captureException(e, { tags: { feature: "year-card" } });
  } finally {
    clearYearCardTimers();
    yearCardBuilding.value = false;
    yearCardScanProgress.value = "";
    yearCardProgress.value = 0;
    yearCardEtaSec.value = 0;
    yearCardScanDone.value = 0;
    yearCardScanTotal.value = 0;
    yearCardCoverDataUrl.value = "";
    yearCardAvatarDataUrl.value = "";
    yearCardSteamAch.value = { unlocked: 0, platinums: 0 };
  }
}

/** Platform yılı verisi hazır olunca true; bağlı platform yoksa / 45 sn'de yüklenmezse false */
async function whenCardReady() {
  const until = Date.now() + 45_000;
  while ((!platformYearLoadedOnce.value || platformYearLoading.value) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 120));
  }
  return platformYearLoadedOnce.value && !platformYearLoading.value && showPlatformYear.value;
}

defineExpose({ buildYearCard, whenCardReady });

async function shareCard() {
  if (!exportRef.value || sharing.value || yearCardBuilding.value) return;
  sharing.value = true;
  try {
    let fontEmbedCss = "";
    try {
      const res = await fetch("/api/font-embed-css");
      if (res.ok) fontEmbedCss = await res.text();
    } catch {
      /* optional */
    }

    const dataUrl = await toPng(exportRef.value, {
      cacheBust: true,
      pixelRatio: 2,
      width: 720,
      height: 900,
      backgroundColor: "#05080f",
      style: { transform: "none", left: "0", top: "0" },
      fontEmbedCss: fontEmbedCss || undefined,
    });
    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = `npmrungame-ozet-${period.value}.png`;
    a.click();
  } catch (e) {
    console.warn("[summary] share failed", e);
    // Fallback: önizlemeyi çek
    if (previewRef.value) {
      try {
        const dataUrl = await toPng(previewRef.value, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: "#05080f",
        });
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `npmrungame-ozet-${period.value}.png`;
        a.click();
      } catch (e2) {
        console.warn("[summary] fallback share failed", e2);
      }
    }
  } finally {
    sharing.value = false;
  }
}
</script>

<template>
  <section id="panel-period-summary" class="pps">
    <header class="pps__head">
      <div>
        <h3>{{ tx("panel.summary.title") }}</h3>
        <p>{{ tx("panel.summary.lead") }}</p>
      </div>
      <div class="pps__tabs">
        <button
          type="button"
          :class="{ 'pps__tab--on': period === 'week' }"
          @click="period = 'week'"
        >
          {{ tx("panel.summary.week") }}
        </button>
        <button
          type="button"
          :class="{ 'pps__tab--on': period === 'month' }"
          @click="period = 'month'"
        >
          {{ tx("panel.summary.month") }}
        </button>
      </div>
    </header>

    <!-- Sayfa önizleme (poster hissi, responsive) -->
    <div ref="previewRef" class="pps-poster k-dark">
      <div class="pps-poster__bg" aria-hidden="true">
        <img v-if="heroCover" :src="heroCover" alt="" />
        <div class="pps-poster__veil" />
        <div class="pps-poster__grain" />
      </div>

      <div class="pps-poster__inner">
        <header class="pps-poster__head">
          <div class="pps-poster__brand-row">
            <img
              src="/media/brand/oyuntakip-logo.png"
              alt=""
              class="pps-poster__logo"
            />
            <span>npmrungame</span>
          </div>
          <div class="pps-poster__identity">
            <img
              v-if="avatarSrc"
              :src="avatarSrc"
              alt=""
              class="pps-poster__avatar"
            />
            <div>
              <strong>{{ displayName }}</strong>
              <p>{{ periodLabel }}</p>
            </div>
          </div>
        </header>

        <div v-if="loading" class="pps-poster__loading">…</div>
        <div v-else class="pps-poster__stats">
          <div class="pps-stat">
            <em>{{ completedInPeriod }}</em>
            <span>{{ tx("panel.summary.finished") }}</span>
          </div>
          <div class="pps-stat">
            <em>{{ hoursApprox || "—" }}</em>
            <span>{{ tx("panel.summary.hours") }}</span>
          </div>
          <div class="pps-stat pps-stat--plat">
            <em>
              {{
                steamLinked || psnLinked || platformHoursTotal > 0
                  ? platformHoursTotal
                  : "—"
              }}
            </em>
            <span>{{ tx("panel.summary.platformYearHoursStat") }}</span>
          </div>
          <div class="pps-stat">
            <em>{{ radarSoon }}</em>
            <span>{{ tx("panel.summary.radarSoon") }}</span>
          </div>
        </div>

        <div class="pps-poster__goals">
          <div>
            <div class="pps-poster__goal-row">
              <span>{{ tx("panel.summary.yearGoal") }}</span>
              <strong>{{ yearDone }}/{{ yearlyGameGoal }}</strong>
            </div>
            <div class="pps-bar">
              <i :style="{ width: `${yearPct}%` }" />
            </div>
          </div>
          <div>
            <div class="pps-poster__goal-row">
              <span>{{ tx("panel.summary.monthGoal") }}</span>
              <strong>{{ monthDone }}/{{ monthlyGoal }}</strong>
            </div>
            <div class="pps-bar">
              <i :style="{ width: `${monthPct}%` }" />
            </div>
          </div>
        </div>

        <div
          v-if="showPlatformYear"
          class="pps-platform"
          :class="{
            'pps-platform--steam': platformLeader === 'steam',
            'pps-platform--psn': platformLeader === 'psn',
            'pps-platform--xbox': platformLeader === 'xbox',
            'pps-platform--epic': platformLeader === 'epic',
            'pps-platform--nintendo': platformLeader === 'nintendo',
          }"
        >
          <div class="pps-platform__top">
            <v-icon :icon="platformLeaderIcon" size="18" />
            <div>
              <strong>{{
                tx("panel.summary.platformYearTitle").replace(
                  "{y}",
                  String(platformYear)
                )
              }}</strong>
              <p>
                {{
                  platformYearLoading
                    ? "…"
                    : tx("panel.summary.platformYearLead").replace(
                        "{p}",
                        platformLeaderLabel
                      )
                }}
              </p>
            </div>
          </div>
          <div class="pps-platform__grid">
            <div
              v-if="steamLinked || steamYear.gamesTouched || steamYear.hoursApprox"
              class="pps-plat"
              :class="{ 'pps-plat--lead': platformLeader === 'steam' }"
            >
              <span class="pps-plat__name">
                <v-icon icon="mdi-steam" size="22" />
                Steam
              </span>
              <strong class="pps-plat__hours">
                <v-icon icon="mdi-clock-outline" size="18" />
                {{ steamYear.hoursApprox }}
                <small>{{ tx("panel.summary.platformYearHours") }}</small>
              </strong>
              <em class="pps-plat__games">
                {{ steamYear.gamesTouched }}
                {{ tx("panel.summary.platformYearGames") }}
                · {{ pctText(steamHoursPct) }}
              </em>
            </div>
            <div
              v-if="psnLinked || psnYear.gamesTouched || psnYear.hoursApprox"
              class="pps-plat"
              :class="{ 'pps-plat--lead': platformLeader === 'psn' }"
            >
              <span class="pps-plat__name">
                <v-icon icon="mdi-sony-playstation" size="22" />
                PlayStation
              </span>
              <strong class="pps-plat__hours">
                <v-icon icon="mdi-clock-outline" size="18" />
                {{ psnYear.hoursApprox }}
                <small>{{ tx("panel.summary.platformYearHours") }}</small>
              </strong>
              <em class="pps-plat__games">
                {{ psnYear.gamesTouched }}
                {{ tx("panel.summary.platformYearGames") }}
                · {{ pctText(psnHoursPct) }}
              </em>
            </div>
            <div
              v-if="xboxLinked || xboxYear.gamesTouched || xboxYear.hoursApprox"
              class="pps-plat"
              :class="{ 'pps-plat--lead': platformLeader === 'xbox' }"
            >
              <span class="pps-plat__name">
                <v-icon icon="mdi-microsoft-xbox" size="22" />
                Xbox
              </span>
              <strong class="pps-plat__hours">
                <v-icon icon="mdi-clock-outline" size="18" />
                {{ xboxYear.hoursApprox }}
                <small>{{ tx("panel.summary.platformYearHours") }}</small>
              </strong>
              <em class="pps-plat__games">
                {{ xboxYear.gamesTouched }}
                {{ tx("panel.summary.platformYearGames") }}
                · {{ pctText(xboxHoursPct) }}
              </em>
            </div>
            <div
              v-if="epicLinked || epicYear.gamesTouched || epicYear.hoursApprox"
              class="pps-plat"
              :class="{ 'pps-plat--lead': platformLeader === 'epic' }"
            >
              <span class="pps-plat__name">
                <v-icon :icon="EPIC_GAMES_ICON" size="22" />
                Epic
              </span>
              <strong class="pps-plat__hours">
                <v-icon icon="mdi-clock-outline" size="18" />
                {{ epicYear.hoursApprox }}
                <small>{{ tx("panel.summary.platformYearHours") }}</small>
              </strong>
              <em class="pps-plat__games">
                {{ epicYear.gamesTouched }}
                {{ tx("panel.summary.platformYearGames") }}
                · {{ pctText(epicHoursPct) }}
              </em>
            </div>
            <div
              v-if="
                nintendoLinked ||
                nintendoYear.gamesTouched ||
                nintendoYear.hoursApprox
              "
              class="pps-plat"
              :class="{ 'pps-plat--lead': platformLeader === 'nintendo' }"
            >
              <span class="pps-plat__name">
                <v-icon icon="mdi-nintendo-switch" size="22" />
                Nintendo
              </span>
              <strong class="pps-plat__hours">
                <v-icon icon="mdi-clock-outline" size="18" />
                {{ nintendoYear.hoursApprox }}
                <small>{{ tx("panel.summary.platformYearHours") }}</small>
              </strong>
              <em class="pps-plat__games">
                {{ nintendoYear.gamesTouched }}
                {{ tx("panel.summary.platformYearGames") }}
                · {{ pctText(nintendoHoursPct) }}
              </em>
            </div>
          </div>

          <div class="pps-platform__share" aria-hidden="true">
            <div class="pps-platform__share-head">
              <span>{{ tx("panel.summary.platformYearShare") }}</span>
              <strong class="pps-platform__share-total">
                <v-icon icon="mdi-clock-outline" size="14" />
                {{ platformHoursTotal }}
                {{ tx("panel.summary.platformYearHours") }}
              </strong>
            </div>
            <div class="pps-platform__bar">
              <i
                v-if="steamHoursPct"
                class="pps-platform__bar-steam"
                :style="{ width: `${steamHoursPct}%` }"
              />
              <i
                v-if="psnHoursPct"
                class="pps-platform__bar-psn"
                :style="{ width: `${psnHoursPct}%` }"
              />
              <i
                v-if="xboxHoursPct"
                class="pps-platform__bar-xbox"
                :style="{ width: `${xboxHoursPct}%` }"
              />
              <i
                v-if="epicHoursPct"
                class="pps-platform__bar-epic"
                :style="{ width: `${epicHoursPct}%` }"
              />
              <i
                v-if="nintendoHoursPct"
                class="pps-platform__bar-nintendo"
                :style="{ width: `${nintendoHoursPct}%` }"
              />
            </div>
            <div class="pps-platform__share-legend">
              <span v-if="steamLinked || steamHoursPct" class="steam"
                ><i />Steam {{ pctText(steamHoursPct) }}</span
              >
              <span v-if="psnLinked || psnHoursPct" class="psn"
                ><i />PlayStation {{ pctText(psnHoursPct) }}</span
              >
              <span v-if="xboxLinked || xboxHoursPct" class="xbox"
                ><i />Xbox {{ pctText(xboxHoursPct) }}</span
              >
              <span v-if="epicLinked || epicHoursPct" class="epic"
                ><i />Epic {{ pctText(epicHoursPct) }}</span
              >
              <span v-if="nintendoLinked || nintendoHoursPct" class="nintendo"
                ><i />Nintendo {{ pctText(nintendoHoursPct) }}</span
              >
            </div>
          </div>

          <small class="pps-platform__hint">{{
            tx("panel.summary.platformYearHint")
          }}</small>
        </div>

        <div v-if="covers.length" class="pps-poster__stack" aria-hidden="true">
          <img
            v-for="(c, i) in covers.slice(0, 4)"
            :key="i"
            :src="c"
            alt=""
          />
        </div>

        <footer class="pps-poster__foot">
          <span>npmrungame</span>
          <span>{{ tx("panel.summary.shareTag") }}</span>
        </footer>
      </div>
    </div>

    <v-dialog
      :model-value="yearCardBuilding"
      persistent
      max-width="380"
      scrim="rgba(2, 6, 14, 0.78)"
      content-class="pps-year-modal"
    >
      <div class="pps-year-loader" role="status" aria-live="polite">
        <div class="pps-year-loader__orb" aria-hidden="true">
          <span class="pps-year-loader__ring pps-year-loader__ring--a" />
          <span class="pps-year-loader__ring pps-year-loader__ring--b" />
          <span class="pps-year-loader__core" />
        </div>
        <p class="pps-year-loader__title">
          {{ yearCardModalStatus }}
        </p>
        <p class="pps-year-loader__lead">
          {{ tx("panel.summary.yearCardBuildingLead") }}
        </p>
        <div class="pps-year-loader__meta">
          <span>{{ yearCardEtaLabel }}</span>
          <strong>{{ yearCardProgressLabel }}</strong>
        </div>
        <div
          class="pps-year-loader__bar pps-year-loader__bar--determinate"
          role="progressbar"
          :aria-valuenow="Math.round(yearCardProgress)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <span :style="{ width: `${Math.min(100, yearCardProgress)}%` }" />
        </div>
      </div>
    </v-dialog>

    <div class="pps-year-export-wrap" aria-hidden="true">
      <div ref="yearCardExportRef">
        <PanelPlayerTradingCard
          :platform="
            yearCardPlatform === 'epic' || yearCardPlatform === 'nintendo'
              ? 'steam'
              : yearCardPlatform
          "
          :persona="displayName || 'npmrungame'"
          :year="yearCardYear"
          :rating="yearCardScore.score"
          :grade="yearCardScore.grade"
          :grade-label="yearCardGradeLabel"
          :avatar-url="yearCardAvatarDataUrl"
          :cover-url="yearCardCoverDataUrl"
          :stats="yearCardTradingStats"
          :tag-line="yearCardTagLine"
        />
      </div>
    </div>

    <!-- Export: sabit 720×900 poster (ekranda gizli) -->
    <div class="pps-export-wrap" aria-hidden="true">
      <div ref="exportRef" class="pps-export k-dark">
        <div class="pps-export__bg">
          <img v-if="exportCovers[0] || heroCover" :src="exportCovers[0] || heroCover" alt="" />
          <div class="pps-export__veil" />
        </div>
        <div class="pps-export__content">
          <div class="pps-export__brand">
            <img src="/media/brand/oyuntakip-logo.png" alt="" />
            <span>npmrungame</span>
          </div>
          <div class="pps-export__who">
            <img v-if="avatarSrc" :src="avatarSrc" alt="" />
            <div>
              <strong>{{ displayName }}</strong>
              <p>{{ periodLabel }}</p>
            </div>
          </div>

          <div class="pps-export__stats">
            <div>
              <em>{{ completedInPeriod }}</em>
              <span>{{ tx("panel.summary.finished") }}</span>
            </div>
            <div>
              <em>{{ hoursApprox || "—" }}</em>
              <span>{{ tx("panel.summary.hours") }}</span>
            </div>
            <div>
              <em>
                {{
                  steamLinked || psnLinked || platformHoursTotal > 0
                    ? platformHoursTotal
                    : "—"
                }}
              </em>
              <span>{{ tx("panel.summary.platformYearHoursStat") }}</span>
            </div>
            <div>
              <em>{{ radarSoon }}</em>
              <span>{{ tx("panel.summary.radarSoon") }}</span>
            </div>
          </div>

          <div class="pps-export__goals">
            <div>
              <div class="pps-export__goal-lab">
                <span>{{ tx("panel.summary.yearGoal") }}</span>
                <b>{{ yearDone }}/{{ yearlyGameGoal }}</b>
              </div>
              <div class="pps-export__bar">
                <i :style="{ width: `${yearPct}%` }" />
              </div>
            </div>
            <div>
              <div class="pps-export__goal-lab">
                <span>{{ tx("panel.summary.monthGoal") }}</span>
                <b>{{ monthDone }}/{{ monthlyGoal }}</b>
              </div>
              <div class="pps-export__bar">
                <i :style="{ width: `${monthPct}%` }" />
              </div>
            </div>
          </div>

          <div v-if="exportCovers.length" class="pps-export__covers">
            <img
              v-for="(c, i) in exportCovers"
              :key="i"
              :src="c"
              alt=""
            />
          </div>

          <div class="pps-export__foot">
            <span>npmrungame</span>
            <span>{{ tx("panel.summary.shareTag") }}</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.pps {
  margin: 0 0 1.25rem;
}

.pps__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.7rem;
}

.pps__head h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
}

.pps__head p {
  margin: 0.2rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
}

.pps__tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.2rem;
  border-radius: 0.75rem;
  background: rgb(var(--ink) / 0.04);
}

.pps__tabs button {
  border: 0;
  border-radius: 0.55rem;
  padding: 0.35rem 0.7rem;
  background: transparent;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}

.pps__tab--on {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16)) !important;
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt)) !important;
}

/* —— Sayfa poster önizleme —— */
.pps-poster {
  position: relative;
  overflow: hidden;
  border-radius: 1.25rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  min-height: 22rem;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
  isolation: isolate;
}

.pps-poster__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.pps-poster__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.08);
  filter: saturate(1.15);
}

.pps-poster__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      165deg,
      rgb(5 8 15 / 0.55) 0%,
      rgb(5 8 15 / 0.82) 42%,
      rgb(5 8 15 / 0.94) 100%
    ),
    radial-gradient(
      ellipse 70% 55% at 90% 10%,
      color-mix(in srgb, rgba(105, 240, 174, 0.22) var(--gk), rgb(37 99 235 / 0.22)),
      transparent 55%
    );
}

.pps-poster__grain {
  position: absolute;
  inset: 0;
  opacity: 0.07;
  background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
  pointer-events: none;
}

.pps-poster__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 1.15rem 1.2rem 1rem;
  min-height: 22rem;
}

.pps-poster__brand-row {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.72rem;
  font-weight: 850;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.pps-poster__logo {
  width: 1.35rem;
  height: 1.35rem;
  border-radius: 0.35rem;
  object-fit: cover;
}

.pps-poster__identity {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 0.85rem;
}

.pps-poster__avatar {
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 999px;
  object-fit: cover;
  border: 2px solid color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
}

.pps-poster__identity strong {
  display: block;
  font-size: 1.35rem;
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.pps-poster__identity p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.84rem;
  font-weight: 600;
}

.pps-poster__loading {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pps-poster__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
}

@media (max-width: 640px) {
  .pps-poster__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.pps-stat {
  padding: 0.7rem 0.55rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  backdrop-filter: blur(8px);
}

.pps-stat em {
  display: block;
  font-style: normal;
  font-size: 1.55rem;
  font-weight: 950;
  line-height: 1;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  letter-spacing: -0.03em;
}

.pps-stat--fire em {
  color: color-mix(in oklab, #ffb74d var(--ck), #835605);
}

.pps-stat--plat em {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.pps-stat span {
  display: block;
  margin-top: 0.35rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.68rem;
  font-weight: 700;
}

.pps-poster__goals {
  display: grid;
  gap: 0.65rem;
}

.pps-poster__goal-row {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
  font-size: 0.78rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.pps-poster__goal-row strong {
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}

.pps-bar {
  height: 0.38rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
  overflow: hidden;
}

.pps-bar i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, #34d399 var(--gk), var(--gb)), color-mix(in srgb, #69f0ae var(--gk), var(--gb)));
}

.pps-platform {
  display: grid;
  gap: 0.7rem;
  padding: 0.85rem 0.85rem 0.8rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgba(5, 8, 15, 0.5) var(--dk), rgb(255 255 255 / 0.5));
}

.pps-platform--steam {
  border-color: rgba(102, 192, 244, 0.35);
  background: color-mix(in srgb, rgba(27, 40, 56, 0.55) var(--dk), rgb(255 255 255 / 0.55));
}

.pps-platform--psn {
  border-color: rgba(0, 112, 209, 0.4);
  background: rgba(0, 55, 110, 0.35);
}

.pps-platform--xbox {
  border-color: rgba(16, 124, 16, 0.45);
  background: color-mix(in srgb, rgba(8, 40, 16, 0.4) var(--dk), rgb(255 255 255 / 0.4));
}

.pps-platform--epic {
  border-color: rgba(167, 139, 250, 0.45);
  background: rgba(40, 20, 70, 0.4);
}

.pps-platform--nintendo {
  border-color: rgba(230, 0, 18, 0.45);
  background: color-mix(in srgb, rgba(50, 10, 16, 0.4) var(--dk), rgb(255 255 255 / 0.4));
}

.pps-platform__top {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
}

.pps-platform__top strong {
  display: block;
  font-size: 0.78rem;
  font-weight: 800;
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}

.pps-platform__top p {
  margin: 0.2rem 0 0;
  font-size: 1rem;
  font-weight: 850;
  letter-spacing: -0.01em;
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.pps-platform__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.55rem;
}

.pps-plat {
  display: grid;
  gap: 0.2rem;
  padding: 0.75rem 0.7rem 0.7rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
}

.pps-plat--lead {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.4) var(--gk), rgb(37 99 235 / 0.4));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.08) var(--gk), rgb(37 99 235 / 0.08));
  box-shadow: 0 0 0 1px color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.pps-plat__name {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.8rem;
  font-weight: 750;
}

.pps-plat__hours {
  display: flex;
  align-items: center;
  gap: 0.32rem;
  margin-top: 0.15rem;
  font-size: 1.55rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.05;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
}

.pps-plat__hours small {
  font-size: 0.82rem;
  font-weight: 800;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pps-platform__share-total {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
}

.pps-plat__games {
  font-style: normal;
  font-size: 0.72rem;
  font-weight: 700;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pps-platform__share {
  display: grid;
  gap: 0.4rem;
}

.pps-platform__share-head {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.72rem;
  font-weight: 750;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pps-platform__share-head strong {
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font-weight: 850;
}

.pps-platform__bar {
  display: flex;
  height: 0.72rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
}

.pps-platform__bar i {
  display: block;
  height: 100%;
  min-width: 0;
}

.pps-platform__bar-steam {
  background: linear-gradient(90deg, color-mix(in srgb, #1b2838 var(--dk), #fff), #66c0f4);
}

.pps-platform__bar-psn {
  background: linear-gradient(90deg, #0070d1, #66c0f4);
}

.pps-platform__bar-xbox {
  background: linear-gradient(90deg, #0e7a0d, #52b043);
}

.pps-platform__bar-epic {
  background: linear-gradient(90deg, #6d28d9, #a78bfa);
}

.pps-platform__bar-nintendo {
  background: linear-gradient(90deg, #b00010, #e60012);
}

.pps-platform__share-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.68rem;
  font-weight: 750;
}

.pps-platform__share-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.pps-platform__share-legend i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
}

.pps-platform__share-legend .steam {
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
}
.pps-platform__share-legend .steam i {
  background: #66c0f4;
}
.pps-platform__share-legend .psn {
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}
.pps-platform__share-legend .psn i {
  background: #0070d1;
}
.pps-platform__share-legend .xbox {
  color: color-mix(in oklab, #9ae6a0 var(--ck), #127429);
}
.pps-platform__share-legend .xbox i {
  background: #107c10;
}
.pps-platform__share-legend .epic {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}
.pps-platform__share-legend .epic i {
  background: #a78bfa;
}
.pps-platform__share-legend .nintendo {
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941);
}
.pps-platform__share-legend .nintendo i {
  background: #e60012;
}

.pps-platform__hint {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.65rem;
  line-height: 1.35;
}

.pps-poster__stack {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-top: auto;
  padding-top: 0.35rem;
}

.pps-poster__stack img {
  width: 4.75rem;
  height: 6.35rem;
  object-fit: cover;
  border-radius: 0.65rem;
  border: 1px solid rgb(var(--ink) / 0.14);
  box-shadow: 0 10px 24px rgb(0 0 0 / calc(0.4 * var(--sh)));
}

.pps-poster__foot {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin-top: 0.25rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.7rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.pps__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.pps__share {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 0.8rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.1) var(--gk), rgb(37 99 235 / 0.1));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
  font: inherit;
  font-size: 0.84rem;
  font-weight: 750;
  cursor: pointer;
}

.pps__share--year {
  border-color: rgba(0, 112, 209, 0.45);
  background: rgba(0, 112, 209, 0.14);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
}

.pps__share:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.pps-year-loader {
  padding: 1.75rem 1.5rem 1.55rem;
  border-radius: 1.15rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.22) var(--gk), rgb(37 99 235 / 0.22));
  background:
    radial-gradient(ellipse 90% 70% at 50% 0%, color-mix(in srgb, rgba(105, 240, 174, 0.14) var(--gk), rgb(37 99 235 / 0.14)), transparent 55%),
    linear-gradient(165deg, color-mix(in srgb, #0b1424 var(--dk), #fff) 0%, color-mix(in srgb, #070d18 var(--dk), #fff) 100%);
  box-shadow: 0 24px 60px rgb(0 0 0 / calc(0.55 * var(--sh)));
  text-align: center;
}

.pps-year-loader__orb {
  position: relative;
  width: 5.5rem;
  height: 5.5rem;
  margin: 0 auto 1.15rem;
}

.pps-year-loader__ring {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  border: 2px solid transparent;
}

.pps-year-loader__ring--a {
  border-top-color: color-mix(in srgb, #69f0ae var(--gk), var(--gb));
  border-right-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  animation: pps-year-spin 1.1s linear infinite;
}

.pps-year-loader__ring--b {
  inset: 0.55rem;
  border-bottom-color: #4fc3f7;
  border-left-color: rgba(79, 195, 247, 0.35);
  animation: pps-year-spin 1.6s linear infinite reverse;
}

.pps-year-loader__core {
  position: absolute;
  inset: 1.35rem;
  border-radius: 999px;
  background:
    radial-gradient(circle at 35% 30%, #d7ffe9, color-mix(in srgb, #69f0ae var(--gk), var(--gb)) 45%, #1b5e20 100%);
  box-shadow:
    0 0 0 4px color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12)),
    0 0 28px color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  animation: pps-year-pulse 1.4s ease-in-out infinite;
}

.pps-year-loader__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: color-mix(in oklab, #ecfdf5 var(--tn), #0f172a);
}

.pps-year-loader__lead {
  margin: 0.45rem 0 0;
  font-size: 0.84rem;
  line-height: 1.45;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pps-year-loader__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 1rem auto 0;
  width: min(100%, 14rem);
  font-size: 0.78rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.pps-year-loader__meta strong {
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
  font-variant-numeric: tabular-nums;
}

.pps-year-loader__bar {
  margin: 0.55rem auto 0;
  width: min(100%, 14rem);
  height: 0.42rem;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(148, 163, 184, 0.18);
}

.pps-year-loader__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, color-mix(in srgb, #69f0ae var(--gk), var(--gb)), #4fc3f7);
  transition: width 0.25s ease;
}

.pps-year-loader__bar--determinate span {
  width: 0;
}

@keyframes pps-year-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes pps-year-pulse {
  0%,
  100% {
    transform: scale(0.92);
    opacity: 0.85;
  }
  50% {
    transform: scale(1);
    opacity: 1;
  }
}


.pps-year-export-wrap {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 540px;
  pointer-events: none;
}

.pps-year-card {
  position: relative;
  width: 720px;
  overflow: hidden;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  background: color-mix(in srgb, #05080f var(--dk), #fff);
  font-family:
    "Segoe UI",
    system-ui,
    -apple-system,
    Roboto,
    Arial,
    sans-serif;
}

.pps-year-card__bg {
  position: absolute;
  inset: 0;
}

.pps-year-card__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.06);
}

.pps-year-card__veil {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    165deg,
    rgb(5 8 15 / 0.55) 0%,
    rgb(5 8 15 / 0.86) 48%,
    rgb(5 8 15 / 0.96) 100%
  );
}

.pps-year-card__inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 1.35rem 1.5rem 1.2rem;
}

.pps-year-card__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.88rem;
  font-weight: 800;
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
}

.pps-year-card__brand img {
  width: 1.55rem;
  height: 1.55rem;
  border-radius: 0.4rem;
  object-fit: cover;
}

.pps-year-card__who {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}

.pps-year-card__who img,
.pps-year-card__avfb {
  width: 3.8rem;
  height: 3.8rem;
  border-radius: 0.9rem;
  object-fit: cover;
  border: 2px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  flex-shrink: 0;
}

.pps-year-card__avfb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
  font-weight: 900;
}

.pps-year-card__who strong {
  display: block;
  font-size: 1.25rem;
  font-weight: 900;
}

.pps-year-card__who p {
  margin: 0.15rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.84rem;
  font-weight: 650;
}

.pps-year-card__score {
  display: grid;
  gap: 0.28rem;
  padding: 0.85rem 0.95rem;
  border-radius: 0.95rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  background: color-mix(in srgb, rgba(8, 20, 16, 0.55) var(--dk), rgb(255 255 255 / 0.55));
}

.pps-year-card__score-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.65rem;
}

.pps-year-card__score-num {
  display: flex;
  align-items: baseline;
  gap: 0.2rem;
}

.pps-year-card__score-num em {
  font-style: normal;
  font-size: 2.4rem;
  font-weight: 900;
  color: color-mix(in oklab, #b9f6ca var(--gk), var(--gt));
  line-height: 1;
}

.pps-year-card__score-num span {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-weight: 800;
}

.pps-year-card__grade {
  padding: 0.25rem 0.7rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 900;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.pps-year-card__grade[data-grade="S"] {
  background: rgba(251, 191, 36, 0.2);
  color: color-mix(in oklab, #fbbf24 var(--ck), #7b5b01);
}

.pps-year-card__score p {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 750;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.pps-year-card__score small {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.7rem;
  line-height: 1.35;
}

.pps-year-card__lines {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}

.pps-year-card__lines li {
  padding: 0.65rem 0.8rem;
  border-radius: 0.8rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
  font-size: 0.88rem;
  font-weight: 750;
}

.pps-year-card__split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.45rem;
}

.pps-year-card__split > div {
  display: grid;
  gap: 0.2rem;
  padding: 0.65rem 0.7rem;
  border-radius: 0.8rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.5) var(--dk), rgb(255 255 255 / 0.5));
}

.pps-year-card__split span {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.74rem;
  font-weight: 750;
}

.pps-year-card__badge {
  display: inline-grid;
  place-items: center;
  min-width: 1.45rem;
  height: 1.45rem;
  padding: 0 0.28rem;
  border-radius: 0.4rem;
  font-style: normal;
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.02em;
}

.pps-year-card__badge--steam {
  background: rgba(102, 192, 244, 0.2);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.pps-year-card__badge--psn {
  background: rgba(0, 112, 209, 0.28);
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
}

.pps-year-card__split strong {
  font-size: 1.05rem;
  font-weight: 900;
}

.pps-year-card__cups {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.pps-year-card__cups span {
  padding: 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.5) var(--dk), rgb(255 255 255 / 0.5));
  font-size: 0.74rem;
  font-weight: 800;
}

.pps-year-card__cups .pt {
  color: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
}
.pps-year-card__cups .g {
  color: color-mix(in oklab, #ffd700 var(--ck), #725f02);
}
.pps-year-card__cups .s {
  color: color-mix(in oklab, #c0c0c0 var(--tk), #0b1220);
}
.pps-year-card__cups .b {
  color: color-mix(in oklab, #cd7f32 var(--ck), #8c4f05);
}

.pps-year-card__hint {
  margin: 0;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.68rem;
  line-height: 1.35;
}

.pps-year-card__foot {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  padding-top: 0.45rem;
  border-top: 1px solid rgb(var(--ink) / 0.08);
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 0.7rem;
  font-weight: 700;
}

/* —— Export poster (offscreen, fixed px) —— */
.pps-export-wrap {
  position: fixed;
  left: -10000px;
  top: 0;
  width: 720px;
  height: 900px;
  overflow: hidden;
  pointer-events: none;
}

.pps-export {
  position: relative;
  width: 720px;
  height: 900px;
  overflow: hidden;
  background: color-mix(in srgb, #05080f var(--dk), #fff);
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
}

.pps-export__bg {
  position: absolute;
  inset: 0;
}

.pps-export__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: scale(1.06);
}

.pps-export__veil {
  position: absolute;
  inset: 0;
  background:
    linear-gradient(
      180deg,
      rgb(5 8 15 / 0.35) 0%,
      rgb(5 8 15 / 0.72) 38%,
      rgb(5 8 15 / 0.96) 100%
    ),
    radial-gradient(
      ellipse 80% 50% at 100% 0%,
      rgba(105, 240, 174, 0.28),
      transparent 50%
    );
}

.pps-export__content {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 48px 44px 40px;
  box-sizing: border-box;
}

.pps-export__brand {
  display: flex;
  align-items: center;
  gap: 12px;
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
  font-size: 18px;
  font-weight: 800;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}

.pps-export__brand img {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  object-fit: cover;
}

.pps-export__who {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 36px;
}

.pps-export__who img {
  width: 72px;
  height: 72px;
  border-radius: 999px;
  object-fit: cover;
  border: 3px solid rgba(105, 240, 174, 0.5);
}

.pps-export__who strong {
  display: block;
  font-size: 40px;
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1.05;
}

.pps-export__who p {
  margin: 8px 0 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 20px;
  font-weight: 600;
}

.pps-export__stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 40px;
}

.pps-export__stats div {
  padding: 22px 18px;
  border-radius: 22px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.58) var(--dk), rgb(255 255 255 / 0.58));
}

.pps-export__stats em {
  display: block;
  font-style: normal;
  font-size: 48px;
  font-weight: 950;
  line-height: 1;
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
  letter-spacing: -0.04em;
}

.pps-export__stats span {
  display: block;
  margin-top: 10px;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 15px;
  font-weight: 700;
}

.pps-export__goals {
  display: grid;
  gap: 18px;
  margin-top: 28px;
}

.pps-export__goal-lab {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 16px;
  font-weight: 650;
}

.pps-export__goal-lab b {
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
  font-weight: 850;
}

.pps-export__bar {
  height: 10px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.12);
  overflow: hidden;
}

.pps-export__bar i {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #34d399, #69f0ae);
}

.pps-export__covers {
  display: flex;
  gap: 14px;
  margin-top: auto;
  padding-top: 28px;
}

.pps-export__covers img {
  width: 128px;
  height: 172px;
  object-fit: cover;
  border-radius: 16px;
  border: 1px solid rgb(var(--ink) / 0.16);
  box-shadow: 0 14px 32px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.pps-export__foot {
  display: flex;
  justify-content: space-between;
  margin-top: 28px;
  padding-top: 18px;
  border-top: 1px solid rgb(var(--ink) / 0.1);
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  font-size: 14px;
  font-weight: 750;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
</style>
