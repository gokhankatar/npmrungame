<script setup lang="ts">
import { sharedFetch } from "~/utils/common/sharedFetch";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";
import { useXboxAuth } from "~/composables/platforms/useXboxAuth";
import { useSteamHub } from "~/composables/platforms/useSteamHub";
import { useSteamInsights } from "~/composables/platforms/useSteamInsights";
import { useDisplayCurrency } from "~/composables/ui/useDisplayCurrency";
import {
  formatSteamMoney,
  moneyCurrencyGlyph,
} from "~/utils/platforms/steamMatch";
import { persistXboxPublicShowcase } from "~/utils/platforms/xboxPublicShowcase";
import { usePlatformImport } from "~/composables/platforms/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

const { $db } = useNuxtApp();
const { tx, locale } = useAppLocale();
const { user } = useUserProfile();
const psn = usePsnAuth();
const xbox = useXboxAuth();
const steamHub = useSteamHub();
const {
  libraryValue,
  libraryValueDisplay,
  libraryValueStats,
  loadLibraryValue,
} = useSteamInsights();
/** Para birimi navbar altındaki sekmeden seçilir (TRY / USD / EUR) */
const { currency: compareCurrency, convertTry } = useDisplayCurrency();

const steamLinked = computed(() =>
  /^\d{17}$/.test(String(user.value?.steamId || ""))
);
const psnLinked = computed(() => psn.linked.value);
const youtubeChannelId = computed(() =>
  String(user.value?.youtubeChannelId || "").trim()
);
const youtubeLinked = computed(() => youtubeChannelId.value.startsWith("UC"));

const xboxLinked = computed(() => xbox.linked.value);

const showSteamCard = computed(() => steamLinked.value);
const showPsnCard = computed(() => psnLinked.value);
const showYtCard = computed(() => youtubeLinked.value);
const showXboxCard = computed(() => xboxLinked.value);

/**
 * Kart genişlikleri:
 * Steam+Xbox → üstte half/half, PSN altta full
 * Steam+PSN (Xbox yok) → half; vb.
 */
type CardKey = "steam" | "epic" | "xbox" | "psn" | "nintendo" | "yt";

/**
 * Sıra (2 sütun): Steam | Epic, Xbox | PSN, Nintendo | YouTube.
 * Bağlı kartlar bu sırayla çiftlenir; tek kalan son kart tam genişlik olur.
 */
const orderedCards = computed<CardKey[]>(() => {
  const out: CardKey[] = [];
  if (showSteamCard.value) out.push("steam");
  if (showEpicCard.value) out.push("epic");
  if (showXboxCard.value) out.push("xbox");
  if (showPsnCard.value) out.push("psn");
  if (showNintendoCard.value) out.push("nintendo");
  if (showYtCard.value) out.push("yt");
  return out;
});

function colClassFor(key: CardKey): string {
  const list = orderedCards.value;
  const i = list.indexOf(key);
  if (i < 0) return "";
  const alone = list.length % 2 === 1 && i === list.length - 1;
  return alone ? "phpc-card--full" : "phpc-card--half";
}

const layoutKind = computed(() => "ordered" as const);

const steamColClass = computed(() => colClassFor("steam"));
const epicColClass = computed(() => colClassFor("epic"));
const psnColClass = computed(() => colClassFor("psn"));
const xboxColClass = computed(() => colClassFor("xbox"));
const nintendoColClass = computed(() => colClassFor("nintendo"));
const ytColClass = computed(() => {
  const base = colClassFor("yt");
  if (!base) return "";
  const hasOthers = orderedCards.value.length > 1;
  return base === "phpc-card--full" && hasOthers
    ? `${base} phpc-card--yt-wide`
    : base;
});

const ytIsWide = computed(() => ytColClass.value.includes("phpc-card--yt-wide"));

type ComparePlat = "steam" | "epic" | "psn" | "xbox" | "nintendo";

/** En az 2 bağlı platform → değer / saat karşılaştırması */
const comparePlatforms = computed(() => {
  const list: ComparePlat[] = [];
  if (showSteamCard.value) list.push("steam");
  if (showEpicCard.value) list.push("epic");
  if (showPsnCard.value) list.push("psn");
  if (showXboxCard.value) list.push("xbox");
  if (showNintendoCard.value) list.push("nintendo");
  return list;
});
/** Kütüphane değeri: Nintendo eShop fiyat tahmini yok → değer blokunda yok */
const valueComparePlatforms = computed(() =>
  comparePlatforms.value.filter((p) => p !== "nintendo")
);
const showPlatformCompare = computed(() => comparePlatforms.value.length >= 2);
const compareHasXbox = computed(() =>
  comparePlatforms.value.includes("xbox")
);
const compareHasEpic = computed(() =>
  comparePlatforms.value.includes("epic")
);
const compareHasPsn = computed(() => comparePlatforms.value.includes("psn"));
const compareHasSteam = computed(() =>
  comparePlatforms.value.includes("steam")
);
const compareHasNintendo = computed(() =>
  comparePlatforms.value.includes("nintendo")
);

/* ── Steam ── */
const steamLoading = ref(false);
const steamBooted = ref(false);
const steamError = ref(false);
const steamProfile = ref<{
  personaname?: string;
  avatarfull?: string | null;
  avatarmedium?: string | null;
} | null>(null);

const steamBusy = computed(
  () =>
    steamLinked.value &&
    (!steamBooted.value || steamLoading.value || libraryValue.value.loading)
);

const steamAvatar = computed(
  () =>
    steamProfile.value?.avatarfull ||
    steamProfile.value?.avatarmedium ||
    ""
);
const steamPersona = computed(
  () => String(steamProfile.value?.personaname || "").trim()
);

async function loadSteamProfile() {
  const steamId = String(user.value?.steamId || "").trim();
  if (!/^\d{17}$/.test(steamId)) {
    steamProfile.value = null;
    return;
  }
  try {
    const res = await sharedFetch<{
      success?: boolean;
      data?: {
        personaname?: string;
        avatarfull?: string;
        avatarmedium?: string;
      } | null;
    }>("/api/steam/player-summary", {
      query: { steamId },
    });
    steamProfile.value = res?.data || null;
  } catch {
    steamProfile.value = null;
  }
}

async function loadSteamValue(opts?: { force?: boolean }) {
  if (!steamLinked.value) return;
  const force = Boolean(opts?.force);
  if (
    !force &&
    libraryValue.value.totalFinalTry != null &&
    libraryValue.value.pricedCount > 0
  ) {
    steamBooted.value = true;
    steamError.value = false;
    void steamHub.ensureProgressScan();
    return;
  }
  steamLoading.value = true;
  steamError.value = false;
  try {
    let owned = await steamHub.loadOwnedGames(
      force || !steamHub.library.value.length
    );
    let games = owned?.games?.length
      ? owned.games
      : steamHub.library.value.slice();
    if (!games.length) {
      owned = await steamHub.loadOwnedGames(true);
      games = owned?.games?.length
        ? owned.games
        : steamHub.library.value.slice();
    }
    if (games.length) {
      await loadLibraryValue(games);
      steamError.value =
        libraryValue.value.totalFinalTry == null &&
        libraryValue.value.pricedCount === 0;
      // Oynanmış oyunlardan toplam başarım (arka planda tarama)
      void steamHub.ensureProgressScan();
    } else {
      steamError.value = true;
    }
  } catch (err) {
    console.warn("[steam] library value load failed", err);
    steamError.value = true;
  } finally {
    steamLoading.value = false;
    steamBooted.value = true;
  }
}

/** Taranan Steam oyunlarındaki açılmış başarımların toplamı */
const steamAchTotal = computed(() => {
  const rows = Object.values(steamHub.progressByApp.value);
  if (!rows.length) return null;
  const sum = rows.reduce((s, p) => s + Number(p.unlocked || 0), 0);
  return sum > 0 || !steamHub.progressScanning.value ? sum : null;
});
const steamAchScanning = computed(
  () =>
    steamHub.progressScanning.value &&
    (steamAchTotal.value == null || steamAchTotal.value === 0)
);

/* ── PSN ── */
const psnLoading = ref(false);
const psnBooted = ref(false);
const psnBusy = computed(
  () =>
    psnLinked.value &&
    (!psnBooted.value || psnLoading.value)
);
const psnHours = ref(0);
const psnGames = ref(0);
const psnValue = ref<{
  totalFinalTry: number | null;
  totalInitialTry: number | null;
  priced: number;
  scanned: number;
  usdTryRate: number | null;
}>({
  totalFinalTry: null,
  totalInitialTry: null,
  priced: 0,
  scanned: 0,
  usdTryRate: null,
});

const psnOnlineId = computed(() =>
  String(user.value?.psnOnlineId || "").trim()
);
const psnAvatar = computed(() => {
  const raw = String(user.value?.psnAvatarUrl || "").trim();
  if (!raw) return "";
  return raw.startsWith("http://") ? `https://${raw.slice(7)}` : raw;
});
const psnLevel = computed(() => Number(user.value?.psnTrophyLevel || 0));
const psnTrophies = computed(() => {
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
const psnTrophyTotal = computed(
  () =>
    psnTrophies.value.bronze +
    psnTrophies.value.silver +
    psnTrophies.value.gold +
    psnTrophies.value.platinum
);

function playDurationHours(raw: string | null | undefined) {
  const s = String(raw || "").trim();
  if (!s) return 0;
  const m = s.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i
  );
  if (!m) return 0;
  return (
    Number(m[1] || 0) * 24 +
    Number(m[2] || 0) +
    Number(m[3] || 0) / 60 +
    Number(m[4] || 0) / 3600
  );
}

function toTryCents(
  cents: number,
  currency: string | null | undefined,
  usdTry: number | null
) {
  const c = (currency || "TRY").toUpperCase();
  if (c === "TRY" || c === "TL") return cents;
  if ((c === "USD" || c === "US") && usdTry && usdTry > 0) {
    return Math.round(cents * usdTry);
  }
  return cents;
}

/** Kütüphane değeri liste fiyatıyla (indirimler düşürmesin); liste fiyatı yoksa satış fiyatı */
const listValue = (v: { totalFinalTry: number | null; totalInitialTry: number | null }) =>
  v.totalInitialTry ?? v.totalFinalTry;

function psnDisplayCents(tryCents: number | null) {
  return convertTry(tryCents);
}

const psnValueDisplay = computed(() =>
  psnDisplayCents(listValue(psnValue.value))
);
const psnValueAvg = computed(() => {
  const d = psnValueDisplay.value;
  if (d.cents == null || !psnValue.value.priced) return null;
  return Math.round(d.cents / psnValue.value.priced);
});

async function loadPsnLib() {
  if (!psnLinked.value || !psn.accessToken.value) {
    psnHours.value = 0;
    psnGames.value = 0;
    return;
  }
  psnLoading.value = true;
  try {
    const res = await sharedFetch<{
      success?: boolean;
      data?: {
        titles?: Array<{
          name?: string;
          playDuration?: string | null;
        }>;
      } | null;
      refreshedToken?: {
        accessToken: string;
        refreshToken: string;
        expiresAt: number;
        refreshTokenExpiresAt?: number;
      } | null;
    }>("/api/psn/played", {
      method: "POST",
      body: { ...psn.authBody(), limit: 200 },
    });
    if (res?.refreshedToken) await psn.persistRefreshed(res.refreshedToken);
    const titles = res?.data?.titles || [];
    psnGames.value = titles.length;
    psnHours.value = Math.round(
      titles.reduce((sum, g) => sum + playDurationHours(g.playDuration), 0)
    );

    const topNames = [...titles]
      .map((g) => ({
        name: String(g.name || "").trim(),
        hours: playDurationHours(g.playDuration),
      }))
      .filter((g) => g.name)
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 24)
      .map((g) => g.name);

    const [est, fx] = await Promise.all([
      topNames.length
        ? $fetch<{
            success?: boolean;
            data?: {
              currency?: string;
              priced?: number;
              scanned?: number;
              totalFinal?: number;
              totalInitial?: number;
              items?: Array<{
                final?: number | null;
                initial?: number | null;
                currency?: string | null;
              }>;
            };
          }>("/api/steam/estimate-by-names", {
            method: "POST",
            body: { names: topNames, cc: "TR" },
          })
        : Promise.resolve(null),
      sharedFetch<{ success?: boolean; data?: { rate?: number } | null }>(
        "/api/fx/usd-try"
      ).catch(() => null),
    ]);

    const usdTry =
      fx?.success && fx.data?.rate ? Number(fx.data.rate) : null;
    const items = est?.data?.items || [];
    let totalFinalTry = 0;
    let totalInitialTry = 0;
    let priced = 0;
    for (const row of items) {
      if (row.final == null) continue;
      priced += 1;
      const cur = row.currency || est?.data?.currency || "TRY";
      totalFinalTry += toTryCents(row.final, cur, usdTry);
      totalInitialTry += toTryCents(
        row.initial ?? row.final,
        cur,
        usdTry
      );
    }

    psnValue.value = {
      totalFinalTry: priced ? totalFinalTry : null,
      totalInitialTry: priced ? totalInitialTry : null,
      priced,
      scanned: Number(est?.data?.scanned || topNames.length),
      usdTryRate: usdTry,
    };
  } catch {
    psnHours.value = 0;
    psnGames.value = 0;
    psnValue.value = {
      totalFinalTry: null,
      totalInitialTry: null,
      priced: 0,
      scanned: 0,
      usdTryRate: null,
    };
  } finally {
    psnLoading.value = false;
    psnBooted.value = true;
  }
}

/* ── YouTube ── */
type YtRecentVideo = {
  id: string;
  title: string;
  thumb: string;
  viewCount: number;
};

const youtubeDash = ref<{
  title: string;
  thumb: string | null;
  customUrl: string | null;
  subs: string | null;
  views: string | null;
  videos: string | null;
  hiddenSubs: boolean;
  recentAvgViews: number | null;
  recent: YtRecentVideo[];
} | null>(null);
const ytLoading = ref(false);
const ytBooted = ref(false);
const ytBusy = computed(
  () =>
    youtubeLinked.value &&
    (!ytBooted.value || ytLoading.value)
);

function formatCount(raw?: string | number | null) {
  if (raw == null || raw === "") return "—";
  const n = typeof raw === "number" ? raw : Number(String(raw));
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return m >= 10
      ? `${Math.round(m)}M`
      : `${m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (n >= 1000) {
    const k = n / 1000;
    return k >= 10
      ? `${Math.round(k)}K`
      : `${k.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return n.toLocaleString(dateLocale());
}

async function loadYoutube() {
  if (!youtubeLinked.value) {
    youtubeDash.value = null;
    return;
  }
  ytLoading.value = true;
  try {
    const res = await $fetch<{
      data?: {
        title?: string | null;
        thumb?: string | null;
        customUrl?: string | null;
        statistics?: {
          subscriberCount?: number | string | null;
          viewCount?: number | string | null;
          videoCount?: number | string | null;
          hiddenSubscriberCount?: boolean;
        } | null;
        ratios?: {
          recentAvgViews?: number | null;
        } | null;
        recentVideos?: Array<{
          id?: string;
          title?: string;
          thumb?: string;
          viewCount?: number;
        }>;
      } | null;
    }>("/api/youtube/channel-insights", {
      query: { channelId: youtubeChannelId.value, recent: 8 },
    });
    const d = res?.data;
    const s = d?.statistics;
    const recent = (d?.recentVideos || [])
      .filter((v) => v?.id && v?.title)
      .slice(0, 6)
      .map((v) => ({
        id: String(v.id),
        title: String(v.title || ""),
        thumb: String(v.thumb || ""),
        viewCount: Number(v.viewCount || 0),
      }));
    youtubeDash.value = {
      title: d?.title || String(user.value?.youtubeTitle || "YouTube"),
      thumb: d?.thumb || String(user.value?.youtubeThumb || "") || null,
      customUrl:
        d?.customUrl || String(user.value?.youtubeCustomUrl || "") || null,
      subs: s?.hiddenSubscriberCount
        ? null
        : s?.subscriberCount != null
          ? String(s.subscriberCount)
          : String(user.value?.youtubeSubscriberCount || "") || null,
      views:
        s?.viewCount != null
          ? String(s.viewCount)
          : String(user.value?.youtubeViewCount || "") || null,
      videos:
        s?.videoCount != null
          ? String(s.videoCount)
          : String(user.value?.youtubeVideoCount || "") || null,
      hiddenSubs: Boolean(s?.hiddenSubscriberCount),
      recentAvgViews:
        d?.ratios?.recentAvgViews != null
          ? Math.round(Number(d.ratios.recentAvgViews))
          : null,
      recent,
    };
  } catch {
    youtubeDash.value = {
      title: String(user.value?.youtubeTitle || "YouTube"),
      thumb: String(user.value?.youtubeThumb || "") || null,
      customUrl: String(user.value?.youtubeCustomUrl || "") || null,
      subs: String(user.value?.youtubeSubscriberCount || "") || null,
      views: String(user.value?.youtubeViewCount || "") || null,
      videos: String(user.value?.youtubeVideoCount || "") || null,
      hiddenSubs: false,
      recentAvgViews: null,
      recent: [],
    };
  } finally {
    ytLoading.value = false;
    ytBooted.value = true;
  }
}

const ytRecentShown = computed(() => {
  const list = youtubeDash.value?.recent || [];
  return ytIsWide.value ? list.slice(0, 6) : list.slice(0, 3);
});

/** Bağlı değilse de aynı sayfaya gider: bağlama düğmesi orada */
const steamCardTo = computed(() =>
  steamLinked.value ? "/dashboard/platforms/steam?tab=insights" : "/dashboard/platforms/steam"
);
const psnCardTo = "/dashboard/platforms/playstation";
const ytCardTo = "/dashboard/platforms/youtube";
const xboxCardTo = "/dashboard/platforms/xbox";

/* ── Xbox ── */
const xboxLoading = ref(false);
const xboxBooted = ref(false);
const xboxGames = ref(0);
const xboxRecent = ref<string | null>(null);
const xboxValue = ref<{
  totalFinalTry: number | null;
  totalInitialTry: number | null;
  priced: number;
  scanned: number;
  usdTryRate: number | null;
}>({
  totalFinalTry: null,
  totalInitialTry: null,
  priced: 0,
  scanned: 0,
  usdTryRate: null,
});
const xboxBusy = computed(
  () => xboxLinked.value && (!xboxBooted.value || xboxLoading.value)
);
const xboxGamertag = computed(() =>
  String(user.value?.xboxGamertag || "").trim()
);
const xboxGamerpic = computed(() =>
  String(user.value?.xboxGamerpic || "").trim()
);
const xboxGamerscore = computed(() => {
  const n = Number(user.value?.xboxGamerscore);
  return Number.isFinite(n) ? n : null;
});
const xboxAchTotal = ref<number | null>(null);
const xboxHours = ref(0);

function formatXboxScore(n: number | null) {
  if (n == null) return "—";
  return n.toLocaleString(locale.value === "en" ? "en-US" : "tr-TR");
}

function formatAchCount(n: number | null) {
  if (n == null) return "—";
  return n.toLocaleString(locale.value === "en" ? "en-US" : "tr-TR");
}

function xboxDisplayCents(tryCents: number | null) {
  return convertTry(tryCents);
}

const xboxValueDisplay = computed(() =>
  xboxDisplayCents(listValue(xboxValue.value))
);
const xboxValueAvg = computed(() => {
  const d = xboxValueDisplay.value;
  if (d.cents == null || !xboxValue.value.priced) return null;
  return Math.round(d.cents / xboxValue.value.priced);
});

function resetXboxValue() {
  xboxValue.value = {
    totalFinalTry: null,
    totalInitialTry: null,
    priced: 0,
    scanned: 0,
    usdTryRate: null,
  };
}

async function loadXboxLib() {
  if (!xboxLinked.value) {
    xboxGames.value = 0;
    xboxRecent.value = null;
    xboxAchTotal.value = null;
    xboxHours.value = 0;
    resetXboxValue();
    return;
  }
  const body = xbox.authBody();
  if (!body.accessToken) {
    xboxBooted.value = true;
    return;
  }
  xboxLoading.value = true;
  try {
    const res = await sharedFetch<{
      titles?: Array<{
        titleId?: string;
        name?: string;
        displayImage?: string | null;
        lastPlayed?: string | null;
        minutesPlayed?: number | null;
        achievement?: {
          currentAchievements?: number;
          totalAchievements?: number;
          currentGamerscore?: number;
          totalGamerscore?: number;
          progressPercentage?: number;
        } | null;
      }>;
      refreshed?: {
        accessToken: string;
        refreshToken: string | null;
        expiresAt: number;
      } | null;
    }>("/api/xbox/titles", {
      method: "POST",
      body: { ...body, maxItems: 100 },
    });
    const titles = res.titles || [];
    xboxGames.value = titles.length;
    xboxAchTotal.value = titles.reduce(
      (sum, t) => sum + Number(t.achievement?.currentAchievements || 0),
      0
    );
    const xboxMinutes = titles.reduce(
      (sum, t) => sum + (Number(t.minutesPlayed) || 0),
      0
    );
    xboxHours.value = Math.round(xboxMinutes / 60);
    xboxRecent.value = String(titles[0]?.name || "").trim() || null;
    await xbox.persistRefreshed(res.refreshed || null);
    const uid = String(user.value?.uid || "").trim();
    if ($db && uid && titles.length) {
      void persistXboxPublicShowcase(
        $db,
        uid,
        titles.map((t) => ({
          titleId: String(t.titleId || ""),
          name: String(t.name || ""),
          displayImage: t.displayImage || null,
          lastPlayed: t.lastPlayed || null,
          achievement: t.achievement || null,
        }))
      ).catch(() => undefined);
    }

    const topNames = [...titles]
      .map((g) => ({
        name: String(g.name || "").trim(),
        minutes: Number(g.minutesPlayed) || 0,
      }))
      .filter((g) => g.name)
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 24)
      .map((g) => g.name);

    const [est, fx] = await Promise.all([
      topNames.length
        ? $fetch<{
            success?: boolean;
            data?: {
              currency?: string;
              priced?: number;
              scanned?: number;
              totalFinal?: number;
              totalInitial?: number;
              items?: Array<{
                final?: number | null;
                initial?: number | null;
                currency?: string | null;
              }>;
            };
          }>("/api/steam/estimate-by-names", {
            method: "POST",
            body: { names: topNames, cc: "TR" },
          })
        : Promise.resolve(null),
      sharedFetch<{ success?: boolean; data?: { rate?: number } | null }>(
        "/api/fx/usd-try"
      ).catch(() => null),
    ]);

    const usdTry =
      fx?.success && fx.data?.rate ? Number(fx.data.rate) : null;
    const items = est?.data?.items || [];
    let totalFinalTry = 0;
    let totalInitialTry = 0;
    let priced = 0;
    for (const row of items) {
      if (row.final == null) continue;
      priced += 1;
      const cur = row.currency || est?.data?.currency || "TRY";
      totalFinalTry += toTryCents(row.final, cur, usdTry);
      totalInitialTry += toTryCents(
        row.initial ?? row.final,
        cur,
        usdTry
      );
    }

    xboxValue.value = {
      totalFinalTry: priced ? totalFinalTry : null,
      totalInitialTry: priced ? totalInitialTry : null,
      priced,
      scanned: Number(est?.data?.scanned || topNames.length),
      usdTryRate: usdTry,
    };
  } catch (err) {
    console.warn("[xbox] home card load failed", err);
    xboxGames.value = 0;
    xboxRecent.value = null;
    xboxAchTotal.value = null;
    xboxHours.value = 0;
    resetXboxValue();
  } finally {
    xboxLoading.value = false;
    xboxBooted.value = true;
  }
}

/* ── Epic Games (companion senkronu) ── */
const epicImp = usePlatformImport("epic");
const nintendoImp = usePlatformImport("nintendo");
/** Epic / Nintendo bağlı mı, veri gelene kadar bilinsin ki kartı iskelet olarak baştan dursun: önce bu tarayıcıda hatırlanan, sonra bağlantı kaydı */
type LocalPlat = "epic" | "nintendo";
const localPlats = ref<LocalPlat[]>([]);
const epicBooted = ref(false);
const nintendoBooted = ref(false);
const localKey = (uid: string) => `npmrungame.home.localPlats.${uid}`;
async function guessLocalPlats(uid: string) {
  epicBooted.value = nintendoBooted.value = false;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(localKey(uid));
  } catch {
    /* depolama kapalı */
  }
  localPlats.value = (["epic", "nintendo"] as const).filter((p) => saved?.split(",").includes(p));
  if (saved !== null) return;
  const r = await $fetch<{ platforms: LocalPlat[] }>("/api/players/platform", { query: { uid } }).catch(() => null);
  if (r && uid === epicImp.uid.value) localPlats.value = r.platforms;
}
function rememberLocalPlats(uid: string) {
  if (!epicBooted.value || !nintendoBooted.value || epicImp.error.value || nintendoImp.error.value || uid !== epicImp.uid.value) return;
  const on = [epicImp.games.value.length && "epic", nintendoImp.games.value.length && "nintendo"].filter(Boolean);
  try {
    localStorage.setItem(localKey(uid), on.join(","));
  } catch {
    /* depolama kapalı */
  }
}
const epicLoading = ref(false);
const epicHours = ref(0);
const epicValue = ref<{
  totalFinalTry: number | null;
  totalInitialTry: number | null;
  priced: number;
  scanned: number;
  usdTryRate: number | null;
}>({
  totalFinalTry: null,
  totalInitialTry: null,
  priced: 0,
  scanned: 0,
  usdTryRate: null,
});

const showEpicCard = computed(() => epicImp.games.value.length > 0 || (!epicBooted.value && localPlats.value.includes("epic")));
const epicGames = computed(() => {
  const s = new Set<string>();
  for (const g of epicImp.games.value) s.add(g.externalGameId || g.title);
  return s.size;
});
/** Epic'te açılan toplam başarım (oyun başına açılanların toplamı) */
const epicAchievements = computed(() =>
  epicImp.games.value.reduce((s, g) => s + (g.achievements?.unlocked || 0), 0)
);
const epicBusy = computed(() => showEpicCard.value && (!epicBooted.value || epicLoading.value));

function epicDisplayCents(tryCents: number | null) {
  return convertTry(tryCents);
}
const epicValueDisplay = computed(() =>
  epicDisplayCents(listValue(epicValue.value))
);
const epicValueAvg = computed(() => {
  const d = epicValueDisplay.value;
  if (d.cents == null || !epicValue.value.priced) return null;
  return Math.round(d.cents / epicValue.value.priced);
});

let epicValueKey = "";
async function loadEpicLib() {
  epicLoading.value = true;
  try {
    await epicImp.load();
    const rows = epicImp.games.value;
    epicHours.value = Math.round(
      rows.reduce((s, g) => s + (g.playtimeSeconds || 0), 0) / 3600
    );
    const seen = new Set<string>();
    const topNames = [...rows]
      .sort((a, b) => (b.playtimeSeconds || 0) - (a.playtimeSeconds || 0))
      .map((g) => String(g.title || "").trim())
      .filter((n) => {
        const k = n.toLowerCase();
        if (!n || seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 24);
    if (!topNames.length) return;
    // Aynı oyun listesi için tekrar fiyat sorgulama
    const key = topNames.join("|");
    if (key === epicValueKey && epicValue.value.priced > 0) return;

    const [est, fx] = await Promise.all([
      $fetch<{
        success?: boolean;
        data?: {
          currency?: string;
          scanned?: number;
          items?: Array<{
            final?: number | null;
            initial?: number | null;
            currency?: string | null;
          }>;
        };
      }>("/api/steam/estimate-by-names", {
        method: "POST",
        body: { names: topNames, cc: "TR" },
      }),
      sharedFetch<{ success?: boolean; data?: { rate?: number } | null }>(
        "/api/fx/usd-try"
      ).catch(() => null),
    ]);
    const usdTry = fx?.success && fx.data?.rate ? Number(fx.data.rate) : null;
    let totalFinalTry = 0;
    let totalInitialTry = 0;
    let priced = 0;
    for (const row of est?.data?.items || []) {
      if (row.final == null) continue;
      priced += 1;
      const cur = row.currency || est?.data?.currency || "TRY";
      totalFinalTry += toTryCents(row.final, cur, usdTry);
      totalInitialTry += toTryCents(row.initial ?? row.final, cur, usdTry);
    }
    epicValue.value = {
      totalFinalTry: priced ? totalFinalTry : null,
      totalInitialTry: priced ? totalInitialTry : null,
      priced,
      scanned: Number(est?.data?.scanned || topNames.length),
      usdTryRate: usdTry,
    };
    epicValueKey = key;
  } catch (err) {
    console.warn("[epic] home card load failed", err);
  } finally {
    epicLoading.value = false;
    epicBooted.value = true;
  }
}

/* Epic hydrate: staggered home queue içinde (aşağıda) */

/* ── Nintendo (companion ZNEJ) ── */
const nintendoLoading = ref(false);
const showNintendoCard = computed(() => nintendoImp.games.value.length > 0 || (!nintendoBooted.value && localPlats.value.includes("nintendo")));
const nintendoGames = computed(() => {
  const s = new Set<string>();
  for (const g of nintendoImp.games.value) s.add(g.externalGameId || g.title);
  return s.size;
});
const nintendoHours = computed(() => {
  let sec = 0;
  for (const g of nintendoImp.games.value) {
    const n = Number(g.playtimeSeconds);
    if (Number.isFinite(n) && n > 0) sec += n;
  }
  return Math.round(sec / 3600);
});
/** En çok oynanan + son oynanan — kartı Xbox/PSN kadar dolu hissettirir */
const nintendoTopGame = computed(() => {
  let best: { title: string; hours: number; img: string | null } | null = null;
  for (const g of nintendoImp.games.value) {
    const sec = Number(g.playtimeSeconds);
    if (!Number.isFinite(sec) || sec <= 0) continue;
    const hours = Math.round(sec / 3600);
    if (!best || hours > best.hours) {
      best = {
        title: String(g.title || "").trim(),
        hours,
        img: g.imageUrl || null,
      };
    }
  }
  return best?.title ? best : null;
});
function formatNintendoDay(isoRaw: string) {
  const iso = String(isoRaw || "").trim();
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** En son oynanan oyun (başlık + tarih) */
const nintendoLastGame = computed(() => {
  let best: {
    title: string;
    dateLabel: string;
    hours: number;
    img: string | null;
  } | null = null;
  let bestIso = "";
  for (const g of nintendoImp.games.value) {
    const iso = String(g.lastPlayedDate || "").trim();
    if (!iso) continue;
    if (!bestIso || iso > bestIso) {
      bestIso = iso;
      const sec = Number(g.playtimeSeconds);
      best = {
        title: String(g.title || "").trim(),
        dateLabel: formatNintendoDay(iso),
        hours: Number.isFinite(sec) && sec > 0 ? Math.round(sec / 3600) : 0,
        img: g.imageUrl || null,
      };
    }
  }
  return best?.title ? best : null;
});

const nintendoRecent = computed(() => {
  return [...nintendoImp.games.value]
    .filter((g) => String(g.lastPlayedDate || "").trim())
    .sort((a, b) =>
      String(b.lastPlayedDate).localeCompare(String(a.lastPlayedDate))
    )
    .slice(0, 3)
    .map((g) => ({
      title: String(g.title || "").trim(),
      img: g.imageUrl || null,
      hours:
        g.playtimeSeconds && g.playtimeSeconds > 0
          ? Math.round(g.playtimeSeconds / 3600)
          : 0,
    }))
    .filter((g) => g.title);
});
const nintendoBusy = computed(
  () => showNintendoCard.value && (!nintendoBooted.value || nintendoLoading.value)
);
async function loadNintendoLib() {
  nintendoLoading.value = true;
  try {
    await nintendoImp.load();
  } catch (err) {
    console.warn("[nintendo] home card load failed", err);
  } finally {
    nintendoLoading.value = false;
    nintendoBooted.value = true;
  }
}
/* Nintendo hydrate: staggered home queue içinde */

const steamHoursTotal = computed(() =>
  Math.round(Number(steamHub.totalPlaytimeMin.value || 0) / 60)
);

const psnHoursTotal = computed(() => Number(psnHours.value || 0));
const xboxHoursTotal = computed(() => Number(xboxHours.value || 0));

function sharePcts(parts: number[]) {
  const total = parts.reduce((s, n) => s + Math.max(0, n), 0);
  const n = parts.length;
  if (!n) return [] as number[];
  if (!total) {
    const even = Math.floor(100 / n);
    const out = Array.from({ length: n }, () => even);
    out[n - 1] = 100 - even * (n - 1);
    return out;
  }
  const raw = parts.map((p) => Math.round((Math.max(0, p) / total) * 100));
  const drift = 100 - raw.reduce((s, x) => s + x, 0);
  raw[raw.length - 1] = Math.max(0, (raw[raw.length - 1] || 0) + drift);
  return raw;
}

const epicHoursTotal = computed(() => Number(epicHours.value || 0));
const nintendoHoursTotal = computed(() => Number(nintendoHours.value || 0));

function hoursForPlat(p: ComparePlat) {
  if (p === "steam") return steamHoursTotal.value;
  if (p === "epic") return epicHoursTotal.value;
  if (p === "psn") return psnHoursTotal.value;
  if (p === "nintendo") return nintendoHoursTotal.value;
  return xboxHoursTotal.value;
}

const hoursCompareTotal = computed(() => {
  let t = 0;
  for (const p of comparePlatforms.value) t += hoursForPlat(p);
  return t;
});

const emptyPlatMap = (): Record<ComparePlat, number> => ({
  steam: 0,
  epic: 0,
  psn: 0,
  xbox: 0,
  nintendo: 0,
});

const hoursPctByPlat = computed(() => {
  const plats = comparePlatforms.value;
  const pcts = sharePcts(plats.map(hoursForPlat));
  const map = emptyPlatMap();
  plats.forEach((p, i) => {
    map[p] = pcts[i] || 0;
  });
  return map;
});

const steamHoursPct = computed(() => hoursPctByPlat.value.steam);
const psnHoursPct = computed(() => hoursPctByPlat.value.psn);
const xboxHoursPct = computed(() => hoursPctByPlat.value.xbox);
const epicHoursPct = computed(() => hoursPctByPlat.value.epic);
const nintendoHoursPct = computed(() => hoursPctByPlat.value.nintendo);

const steamValueTryCents = computed(() => listValue(libraryValue.value));
const psnValueTryCents = computed(() => listValue(psnValue.value));
const xboxValueTryCents = computed(() => listValue(xboxValue.value));

function compareCents(tryCents: number | null) {
  return convertTry(tryCents).cents;
}

const steamCompareCents = computed(() =>
  compareCents(steamValueTryCents.value)
);
const psnCompareCents = computed(() => compareCents(psnValueTryCents.value));
const xboxCompareCents = computed(() => compareCents(xboxValueTryCents.value));
const epicCompareCents = computed(() =>
  compareCents(listValue(epicValue.value))
);

function valueCentsForPlat(p: ComparePlat) {
  if (p === "steam") return steamCompareCents.value || 0;
  if (p === "epic") return epicCompareCents.value || 0;
  if (p === "psn") return psnCompareCents.value || 0;
  if (p === "xbox") return xboxCompareCents.value || 0;
  return 0; // nintendo: eShop tahmini yok
}

const valueCompareTotal = computed(() => {
  let t = 0;
  for (const p of valueComparePlatforms.value) t += valueCentsForPlat(p);
  return t;
});

const valuePctByPlat = computed(() => {
  const plats = valueComparePlatforms.value;
  const pcts = sharePcts(plats.map(valueCentsForPlat));
  const map = emptyPlatMap();
  plats.forEach((p, i) => {
    map[p] = pcts[i] || 0;
  });
  return map;
});

const steamValuePct = computed(() => valuePctByPlat.value.steam);
const psnValuePct = computed(() => valuePctByPlat.value.psn);
const xboxValuePct = computed(() => valuePctByPlat.value.xbox);
const epicValuePct = computed(() => valuePctByPlat.value.epic);

/** Karşılaştırmada büyükten küçüğe sıra: platform → 0,1,2… (eşitlikte sabit sıra) */
function rankMap(
  scores: Record<ComparePlat, number>,
  plats: ComparePlat[]
): Record<ComparePlat, number> {
  const sorted = [...plats].sort(
    (a, b) => (scores[b] || 0) - (scores[a] || 0)
  );
  const out = emptyPlatMap();
  sorted.forEach((p, i) => {
    out[p] = i;
  });
  return out;
}

const hoursRank = computed(() =>
  rankMap(
    {
      steam: steamHoursTotal.value,
      epic: epicHoursTotal.value,
      psn: psnHoursTotal.value,
      xbox: xboxHoursTotal.value,
      nintendo: nintendoHoursTotal.value,
    },
    comparePlatforms.value
  )
);
const valueRank = computed(() =>
  rankMap(
    {
      steam: steamCompareCents.value || 0,
      epic: epicCompareCents.value || 0,
      psn: psnCompareCents.value || 0,
      xbox: xboxCompareCents.value || 0,
      nintendo: 0,
    },
    valueComparePlatforms.value
  )
);
/** CSS order (çift sayılar; toplam etiketi iki öğe arasına girsin diye) */
function cmpOrder(map: Record<ComparePlat, number>, p: ComparePlat) {
  return { order: map[p] * 2 };
}

function pickLeader(
  scores: Partial<Record<ComparePlat, number | null>>
): ComparePlat | "tie" {
  const plats = comparePlatforms.value.filter(
    (p) => scores[p] != null && Number.isFinite(scores[p] as number)
  );
  if (!plats.length) return "tie";
  let best = plats[0]!;
  let bestVal = Number(scores[best] || 0);
  let tie = false;
  for (let i = 1; i < plats.length; i++) {
    const p = plats[i]!;
    const v = Number(scores[p] || 0);
    if (v > bestVal) {
      best = p;
      bestVal = v;
      tie = false;
    } else if (v === bestVal) {
      tie = true;
    }
  }
  return tie ? "tie" : best;
}

const hoursLeader = computed(() =>
  pickLeader({
    steam: compareHasSteam.value ? steamHoursTotal.value : null,
    psn: compareHasPsn.value ? psnHoursTotal.value : null,
    xbox: compareHasXbox.value ? xboxHoursTotal.value : null,
    epic: compareHasEpic.value ? epicHoursTotal.value : null,
    nintendo: compareHasNintendo.value ? nintendoHoursTotal.value : null,
  })
);

const valueLeader = computed(() =>
  pickLeader({
    steam: compareHasSteam.value ? steamCompareCents.value : null,
    psn: compareHasPsn.value ? psnCompareCents.value : null,
    xbox: compareHasXbox.value ? xboxCompareCents.value : null,
    epic: compareHasEpic.value ? epicCompareCents.value : null,
  })
);

function compareLeaderLabel(lead: ComparePlat | "tie") {
  if (lead === "tie") return tx("panel.home.compareTie");
  if (lead === "steam") return tx("panel.home.compareSteamLead");
  if (lead === "psn") return tx("panel.home.comparePsnLead");
  if (lead === "epic") return tx("panel.home.compareEpicLead");
  if (lead === "nintendo") return tx("panel.home.compareNintendoLead");
  return tx("panel.home.compareXboxLead");
}

const compareBusy = computed(
  () =>
    showPlatformCompare.value &&
    ((compareHasSteam.value && steamBusy.value) ||
      (compareHasPsn.value && psnBusy.value) ||
      (compareHasXbox.value && xboxBusy.value) ||
      (compareHasEpic.value && epicBusy.value) ||
      (compareHasNintendo.value && nintendoBusy.value))
);

/** Bağlı platformların tahmini toplam kütüphane değeri */
const showTotalSpend = computed(
  () =>
    showSteamCard.value ||
    showPsnCard.value ||
    showXboxCard.value ||
    showEpicCard.value
);

const totalSpendTryCents = computed(() => {
  let sum = 0;
  let any = false;
  if (showSteamCard.value && steamValueTryCents.value != null) {
    sum += steamValueTryCents.value;
    any = true;
  }
  if (showPsnCard.value && psnValueTryCents.value != null) {
    sum += psnValueTryCents.value;
    any = true;
  }
  if (showXboxCard.value && xboxValueTryCents.value != null) {
    sum += xboxValueTryCents.value;
    any = true;
  }
  if (showEpicCard.value && listValue(epicValue.value) != null) {
    sum += listValue(epicValue.value)!;
    any = true;
  }
  return any ? sum : null;
});

const totalSpendCents = computed(() =>
  compareCents(totalSpendTryCents.value)
);

const totalSpendBusy = computed(
  () =>
    showTotalSpend.value &&
    ((showSteamCard.value && steamBusy.value) ||
      (showPsnCard.value && psnBusy.value) ||
      (showXboxCard.value && xboxBusy.value) ||
      (showEpicCard.value && epicBusy.value))
);

const totalSpendParts = computed(() => {
  const parts: {
    id: ComparePlat | "epic";
    label: string;
    icon: string;
    cents: number | null;
  }[] = [];
  if (showSteamCard.value) {
    parts.push({
      id: "steam",
      label: "Steam",
      icon: "mdi-steam",
      cents: steamCompareCents.value,
    });
  }
  if (showPsnCard.value) {
    parts.push({
      id: "psn",
      label: "PlayStation",
      icon: "mdi-sony-playstation",
      cents: psnCompareCents.value,
    });
  }
  if (showXboxCard.value) {
    parts.push({
      id: "xbox",
      label: "Xbox",
      icon: "mdi-microsoft-xbox",
      cents: xboxCompareCents.value,
    });
  }
  if (showEpicCard.value) {
    parts.push({
      id: "epic",
      label: "Epic Games",
      icon: EPIC_GAMES_ICON,
      cents: compareCents(listValue(epicValue.value)),
    });
  }
  return parts;
});

const totalSpendPlatCount = computed(() => totalSpendParts.value.length);

// Kütüphane değeri artık sunucuda (rank cron, günde 1) hesaplanıp yazılıyor.
/** Paralel PSN+Xbox+Steam+Epic → ERR_NETWORK_CHANGED; sırayla hydrate */
const HOME_CARD_GAP_MS = 140;
let homeHydrateGen = 0;
let homeHydrateTimer: ReturnType<typeof setTimeout> | null = null;

function sleep(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

async function hydrateHomePlatformCards() {
  const gen = ++homeHydrateGen;
  const gap = () => sleep(HOME_CARD_GAP_MS);

  // Kendi veritabanımızdan gelir, dış platformların sırasını beklemez
  const uid = epicImp.uid.value;
  if (uid) void Promise.allSettled([loadEpicLib(), loadNintendoLib()]).then(() => rememberLocalPlats(uid));

  if (steamLinked.value) {
    steamBooted.value = false;
    await Promise.allSettled([loadSteamProfile(), loadSteamValue()]);
  } else {
    steamBooted.value = false;
    steamError.value = false;
    steamProfile.value = null;
  }
  if (gen !== homeHydrateGen) return;
  await gap();

  if (psnLinked.value) {
    psnBooted.value = false;
    await loadPsnLib().catch(() => null);
  } else {
    psnBooted.value = false;
  }
  if (gen !== homeHydrateGen) return;
  await gap();

  if (xboxLinked.value) {
    xboxBooted.value = false;
    await loadXboxLib().catch(() => null);
  } else {
    xboxGames.value = 0;
    xboxRecent.value = null;
    resetXboxValue();
    xboxBooted.value = false;
  }
  if (gen !== homeHydrateGen) return;
  await gap();

  if (youtubeLinked.value) {
    ytBooted.value = false;
    await loadYoutube().catch(() => null);
  } else {
    youtubeDash.value = null;
    ytBooted.value = false;
  }
}

function scheduleHomeHydrate() {
  if (homeHydrateTimer) clearTimeout(homeHydrateTimer);
  homeHydrateTimer = setTimeout(() => {
    homeHydrateTimer = null;
    void hydrateHomePlatformCards();
  }, 250);
}

watch(
  [
    steamLinked,
    psnLinked,
    xboxLinked,
    youtubeLinked,
    () => epicImp.uid.value,
    () => nintendoImp.uid.value,
  ],
  () => {
    scheduleHomeHydrate();
  },
  { immediate: true }
);

watch(() => epicImp.uid.value, (uid) => uid && import.meta.client && void guessLocalPlats(uid), { immediate: true });

onBeforeUnmount(() => {
  if (homeHydrateTimer) clearTimeout(homeHydrateTimer);
  homeHydrateGen += 1;
});
</script>

<template>
  <section class="phpc">
    <!-- Tüm bağlı kütüphaneler — compact toplam (en üstte) -->
    <article
      v-if="showTotalSpend"
      class="phpc-total phpc-total--compact"
      :title="tx('panel.home.totalSpendHint')"
    >
      <div class="phpc-total__glow" aria-hidden="true" />
      <div class="phpc-total__row">
        <div class="phpc-total__title">
          <span class="phpc-total__ico" aria-hidden="true">
            <v-icon icon="mdi-wallet-outline" size="18" />
          </span>
          <div>
            <h3>{{ tx("panel.home.totalSpendTitle") }}</h3>
            <p>
              {{
                tx("panel.home.totalSpendCompactParts").replace(
                  "{n}",
                  String(totalSpendPlatCount)
                )
              }}
              · {{ tx("panel.home.totalSpendHint") }}
            </p>
          </div>
        </div>
        <div class="phpc-total__end">
          <div
            v-if="totalSpendBusy"
            class="phpc-total__skel"
            aria-busy="true"
            aria-label="Loading"
          />
          <p v-else class="phpc-total__big">
            <span class="phpc-money-glyph" aria-hidden="true">{{
              moneyCurrencyGlyph(compareCurrency)
            }}</span>
            <PanelCountMoney
              :cents="totalSpendCents"
              :currency="compareCurrency"
            />
          </p>
        </div>
      </div>
      <ul v-if="!totalSpendBusy" class="phpc-total__parts">
        <li
          v-for="part in totalSpendParts"
          :key="part.id"
          class="phpc-total__part"
          :data-plat="part.id"
        >
          <span class="phpc-total__part-label">
            <v-icon :icon="part.icon" size="14" />
            {{ part.label }}
          </span>
          <strong>
            <span class="phpc-money-glyph" aria-hidden="true">{{
              moneyCurrencyGlyph(compareCurrency)
            }}</span>
            <PanelCountMoney
              :cents="part.cents"
              :currency="compareCurrency"
              :duration="800"
            />
          </strong>
        </li>
      </ul>
    </article>

    <div
      class="phpc__grid"
      :class="{ 'phpc__grid--pair': orderedCards.length > 1 }"
    >
      <!-- Steam -->
      <NuxtLink
        v-if="showSteamCard"
        :to="steamCardTo"
        class="phpc-card phpc-card--steam"
        :class="steamColClass"
      >
        <span class="phpc-card__bg" aria-hidden="true">
          <v-icon class="phpc-card__wm" icon="mdi-steam" size="200" />
        </span>
        <div class="phpc-card__head">
          <div class="phpc-card__title">
            <span class="phpc-card__ico phpc-card__ico--steam">
              <v-icon icon="mdi-steam" size="18" />
            </span>
            <div>
              <h3>{{ tx("panel.home.steamLibTitle") }}</h3>
            </div>
          </div>
          <div class="phpc-card__head-end">
            <img
              v-if="steamAvatar"
              :src="steamAvatar"
              alt=""
              class="phpc-card__av"
              referrerpolicy="no-referrer"
            />
            <span
              v-else
              class="phpc-card__av phpc-card__av--steam-fb"
              aria-hidden="true"
            >
              <v-icon icon="mdi-steam" size="18" />
            </span>
          </div>
        </div>

        <div
          v-if="steamBusy"
          class="phpc-skel"
          aria-busy="true"
          aria-label="Loading"
        >
          <i class="phpc-skel__big" />
          <div class="phpc-skel__pills"><i /><i /><i /></div>
          <div class="phpc-skel__chips"><i /><i /></div>
        </div>
        <template v-else>
          <p class="phpc-card__big phpc-card__big--steam">
            <template
              v-if="steamError && libraryValueDisplay.cents == null"
            >
              {{ tx("panel.steam.valueEmpty") }}
            </template>
            <template v-else>
              <span class="phpc-money-glyph" aria-hidden="true">{{
                moneyCurrencyGlyph(libraryValueDisplay.currency)
              }}</span>
              <PanelCountMoney
                :cents="libraryValueDisplay.cents"
                :currency="libraryValueDisplay.currency"
              />
            </template>
          </p>
          <p v-if="steamPersona" class="phpc-card__persona">
            {{ steamPersona }}
          </p>
          <ul class="phpc-stats">
            <li v-if="libraryValueStats.saleCents != null">
              <span
                ><v-icon icon="mdi-tag-outline" size="14" />{{
                  tx("panel.steam.valueSale")
                }}</span
              >
              <strong>
                {{
                  formatSteamMoney(
                    libraryValueStats.saleCents,
                    libraryValueStats.currency
                  )
                }}
              </strong>
            </li>
            <li
              v-if="libraryValueStats.saveCents != null"
              class="phpc-stats__save"
            >
              <span
                ><v-icon icon="mdi-percent-outline" size="14" />{{
                  tx("panel.steam.valueSave")
                }}</span
              >
              <strong>
                −{{
                  formatSteamMoney(
                    libraryValueStats.saveCents,
                    libraryValueStats.currency
                  )
                }}
              </strong>
            </li>
            <li>
              <span
                ><v-icon icon="mdi-trophy-outline" size="14" />{{
                  tx("panel.steam.cardStatAch")
                }}</span
              >
              <strong>
                <template v-if="steamAchScanning && steamAchTotal == null"
                  >…</template
                >
                <template v-else>{{
                  formatAchCount(steamAchTotal ?? 0)
                }}</template>
              </strong>
            </li>
          </ul>
          <div v-if="steamError" class="phpc-chips">
            <button
              v-if="steamError"
              type="button"
              class="phpc-chips__retry"
              @click.stop.prevent="loadSteamValue({ force: true })"
            >
              {{ tx("panel.home.demoRetry") }}
            </button>
            <span v-if="steamError" class="phpc-chips__hint">
              {{ tx("panel.steam.valueEmptyHint") }}
            </span>
          </div>
        </template>
      </NuxtLink>

      <!-- Xbox / Game Pass — Steam ile üstte half/half -->
      <NuxtLink
        v-if="showXboxCard"
        :to="xboxCardTo"
        class="phpc-card phpc-card--xbox"
        :class="xboxColClass"
      >
        <span class="phpc-card__bg" aria-hidden="true">
          <v-icon class="phpc-card__wm" icon="mdi-microsoft-xbox" size="200" />
        </span>
        <div class="phpc-card__head">
          <div class="phpc-card__title">
            <span class="phpc-card__ico phpc-card__ico--xbox">
              <v-icon icon="mdi-microsoft-xbox" size="18" />
            </span>
            <div>
              <h3>{{ tx("panel.xbox.libTitle") }}</h3>
            </div>
          </div>
          <div class="phpc-card__head-end">
            <img
              v-if="xboxGamerpic"
              :src="xboxGamerpic"
              alt=""
              class="phpc-card__av"
              referrerpolicy="no-referrer"
            />
            <span
              v-else
              class="phpc-card__av phpc-card__av--xbox-fb"
              aria-hidden="true"
            >
              <v-icon icon="mdi-microsoft-xbox" size="18" />
            </span>
          </div>
        </div>

        <div
          v-if="xboxBusy"
          class="phpc-skel"
          aria-busy="true"
          aria-label="Loading"
        >
          <i class="phpc-skel__big" />
          <i class="phpc-skel__line" />
          <div class="phpc-skel__pills"><i /><i /><i /><i /></div>
          <div class="phpc-skel__chips"><i /><i /></div>
        </div>
        <template v-else>
          <p class="phpc-card__big phpc-card__big--xbox">
            <span class="phpc-money-glyph" aria-hidden="true">{{
              moneyCurrencyGlyph(xboxValueDisplay.currency)
            }}</span>
            <PanelCountMoney
              :cents="xboxValueDisplay.cents"
              :currency="xboxValueDisplay.currency"
            />
          </p>
          <p class="phpc-card__persona">
            {{ xboxGamertag || "Xbox" }}
            <template v-if="xboxRecent"> · {{ xboxRecent }}</template>
          </p>
          <ul class="phpc-stats">
            <li>
              <span
                ><v-icon icon="mdi-star-circle-outline" size="14" />{{
                  tx("panel.xbox.gamerscore")
                }}</span
              >
              <strong>{{ formatXboxScore(xboxGamerscore) }}</strong>
            </li>
            <li>
              <span
                ><v-icon icon="mdi-trophy-outline" size="14" />{{
                  tx("panel.xbox.libAchievements")
                }}</span
              >
              <strong>{{ formatAchCount(xboxAchTotal ?? 0) }}</strong>
            </li>
            <li>
              <span
                ><v-icon icon="mdi-gamepad-variant-outline" size="14" />{{
                  tx("panel.xbox.cardGames")
                }}</span
              >
              <strong>{{ xboxGames }}</strong>
            </li>
          </ul>
        </template>
      </NuxtLink>

      <!-- PlayStation — Steam+Xbox varken full (col-12) -->
      <NuxtLink
        v-if="showPsnCard"
        :to="psnCardTo"
        class="phpc-card phpc-card--psn"
        :class="psnColClass"
      >
        <span class="phpc-card__bg" aria-hidden="true">
          <v-icon class="phpc-card__wm" icon="mdi-sony-playstation" size="200" />
        </span>
        <div class="phpc-card__head">
          <div class="phpc-card__title">
            <span class="phpc-card__ico phpc-card__ico--psn">
              <v-icon icon="mdi-sony-playstation" size="18" />
            </span>
            <div>
              <h3>{{ tx("panel.psn.libTitle") }}</h3>
            </div>
          </div>
          <div class="phpc-card__head-end">
            <img
              v-if="psnAvatar"
              :src="psnAvatar"
              alt=""
              class="phpc-card__av"
              referrerpolicy="no-referrer"
            />
            <span
              v-else
              class="phpc-card__av phpc-card__av--psn-fb"
              aria-hidden="true"
            >
              <v-icon icon="mdi-sony-playstation" size="18" />
            </span>
          </div>
        </div>

        <div
          v-if="psnBusy"
          class="phpc-skel"
          aria-busy="true"
          aria-label="Loading"
        >
          <i class="phpc-skel__big" />
          <i class="phpc-skel__line" />
          <div class="phpc-skel__pills"><i /><i /><i /><i /></div>
          <div class="phpc-skel__chips"><i /><i /></div>
        </div>
        <template v-else>
          <p class="phpc-card__big phpc-card__big--psn">
            <span class="phpc-money-glyph" aria-hidden="true">{{
              moneyCurrencyGlyph(psnValueDisplay.currency)
            }}</span>
            <PanelCountMoney
              :cents="psnValueDisplay.cents"
              :currency="psnValueDisplay.currency"
            />
          </p>
          <p class="phpc-card__persona">
            {{ psnOnlineId }}
            <template v-if="psnHours">
              · {{ tx("panel.psn.hoursShort").replace("{h}", String(psnHours)) }}
            </template>
          </p>
          <ul class="phpc-stats">
            <li>
              <span><v-icon icon="mdi-gamepad-variant-outline" size="14" />{{ tx("panel.psn.libGames") }}</span>
              <strong>{{ psnGames }}</strong>
            </li>
            <li>
              <span><v-icon icon="mdi-trophy-outline" size="14" />{{ tx("panel.psn.libTrophies") }}</span>
              <strong>{{ psnTrophyTotal }}</strong>
            </li>
            <li v-if="psnTrophies.platinum">
              <span><v-icon icon="mdi-trophy-award" size="14" />{{ tx("panel.psn.libPlat") }}</span>
              <strong>{{ psnTrophies.platinum }}</strong>
            </li>
            <li v-if="psnLevel">
              <span><v-icon icon="mdi-star-circle-outline" size="14" />{{ tx("panel.psn.libLevel") }}</span>
              <strong>{{ psnLevel }}</strong>
            </li>
          </ul>
        </template>
      </NuxtLink>

      <!-- Epic Games (companion senkronu) -->
      <NuxtLink
        v-if="showEpicCard"
        to="/dashboard/platforms/epic"
        class="phpc-card phpc-card--epic"
        :class="epicColClass"
      >
        <span class="phpc-card__bg" aria-hidden="true">
          <v-icon class="phpc-card__wm" :icon="EPIC_GAMES_ICON" size="190" />
        </span>
        <div class="phpc-card__head">
          <div class="phpc-card__title">
            <span class="phpc-card__ico phpc-card__ico--epic">
              <v-icon :icon="EPIC_GAMES_ICON" size="18" />
            </span>
            <div>
              <h3>{{ tx("panel.epic.libTitle") }}</h3>
            </div>
          </div>
          <div class="phpc-card__head-end">
            <span class="phpc-card__av phpc-card__av--epic-fb" aria-hidden="true">
              <v-icon :icon="EPIC_GAMES_ICON" size="18" />
            </span>
          </div>
        </div>

        <div
          v-if="epicBusy"
          class="phpc-skel"
          aria-busy="true"
          aria-label="Loading"
        >
          <i class="phpc-skel__big" />
          <div class="phpc-skel__pills"><i /><i /><i /></div>
          <div class="phpc-skel__chips"><i /><i /></div>
        </div>
        <template v-else>
          <p class="phpc-card__big phpc-card__big--epic">
            <span class="phpc-money-glyph" aria-hidden="true">{{
              moneyCurrencyGlyph(epicValueDisplay.currency)
            }}</span>
            <PanelCountMoney
              :cents="epicValueDisplay.cents"
              :currency="epicValueDisplay.currency"
            />
          </p>
          <ul class="phpc-stats">
            <li>
              <span><v-icon icon="mdi-gamepad-variant-outline" size="14" />{{ tx("panel.epic.libGames") }}</span>
              <strong>{{ epicGames }}</strong>
            </li>
            <li v-if="epicHours">
              <span><v-icon icon="mdi-clock-outline" size="14" />{{ tx("panel.epic.libHours") }}</span>
              <strong>{{ epicHours.toLocaleString(dateLocale()) }}</strong>
            </li>
            <li v-if="epicAchievements">
              <span><v-icon icon="mdi-trophy-outline" size="14" />{{ tx("panel.steam.cardStatAch") }}</span>
              <strong>{{ epicAchievements.toLocaleString(dateLocale()) }}</strong>
            </li>
          </ul>
        </template>
      </NuxtLink>

      <!-- Nintendo (companion ZNEJ) -->
      <NuxtLink
        v-if="showNintendoCard"
        to="/dashboard/platforms/nintendo"
        class="phpc-card phpc-card--nintendo"
        :class="nintendoColClass"
      >
        <span class="phpc-card__bg" aria-hidden="true">
          <v-icon class="phpc-card__wm" icon="mdi-nintendo-switch" size="190" />
        </span>
        <div class="phpc-card__head">
          <div class="phpc-card__title">
            <span class="phpc-card__ico phpc-card__ico--nintendo">
              <v-icon icon="mdi-nintendo-switch" size="18" />
            </span>
            <div>
              <h3>{{ tx("panel.nintendo.libTitle") }}</h3>
            </div>
          </div>
          <div class="phpc-card__head-end">
            <span class="phpc-card__av phpc-card__av--nintendo-fb" aria-hidden="true">
              <v-icon icon="mdi-nintendo-switch" size="18" />
            </span>
          </div>
        </div>

        <div
          v-if="nintendoBusy"
          class="phpc-skel"
          aria-busy="true"
          aria-label="Loading"
        >
          <i class="phpc-skel__big" />
          <div class="phpc-skel__pills"><i /><i /></div>
        </div>
        <template v-else>
          <p class="phpc-card__big phpc-card__big--nintendo">
            <span class="phpc-card__big-num">{{
              nintendoHours.toLocaleString(dateLocale())
            }}</span>
            <span class="phpc-card__unit">{{
              tx("panel.nintendo.libHours")
            }}</span>
          </p>

          <div
            v-if="nintendoTopGame || nintendoLastGame"
            class="phpc-nintendo-highlights"
          >
            <div
              v-if="nintendoTopGame"
              class="phpc-nintendo-chip"
              :title="nintendoTopGame.title"
            >
              <span class="phpc-nintendo-chip__label">
                <v-icon icon="mdi-fire" size="12" />
                {{ tx("panel.nintendo.mostPlayed") }}
              </span>
              <strong class="phpc-nintendo-chip__title">{{
                nintendoTopGame.title
              }}</strong>
              <em v-if="nintendoTopGame.hours" class="phpc-nintendo-chip__meta">
                {{ nintendoTopGame.hours.toLocaleString(dateLocale()) }}
                {{ tx("panel.nintendo.libHours") }}
              </em>
            </div>
            <div
              v-if="nintendoLastGame"
              class="phpc-nintendo-chip"
              :title="nintendoLastGame.title"
            >
              <span class="phpc-nintendo-chip__label">
                <v-icon icon="mdi-calendar-clock" size="12" />
                {{ tx("panel.nintendo.lastPlayed") }}
              </span>
              <strong class="phpc-nintendo-chip__title">{{
                nintendoLastGame.title
              }}</strong>
              <em class="phpc-nintendo-chip__meta">
                <template v-if="nintendoLastGame.dateLabel">{{
                  nintendoLastGame.dateLabel
                }}</template>
                <template
                  v-if="nintendoLastGame.dateLabel && nintendoLastGame.hours"
                >
                  ·
                </template>
                <template v-if="nintendoLastGame.hours">
                  {{ nintendoLastGame.hours.toLocaleString(dateLocale()) }}
                  {{ tx("panel.nintendo.libHours") }}
                </template>
              </em>
            </div>
          </div>

          <ul class="phpc-stats">
            <li>
              <span
                ><v-icon icon="mdi-gamepad-variant-outline" size="14" />{{
                  tx("panel.nintendo.libGames")
                }}</span
              >
              <strong>{{ nintendoGames }}</strong>
            </li>
          </ul>
          <div v-if="nintendoRecent.length" class="phpc-nintendo-recent">
            <span
              v-for="(g, i) in nintendoRecent"
              :key="`${g.title}-${i}`"
              class="phpc-nintendo-recent__item"
              :title="g.title"
            >
              <img
                v-if="g.img"
                :src="g.img"
                :alt="g.title"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <span v-else class="phpc-nintendo-recent__ph" aria-hidden="true">
                <v-icon icon="mdi-nintendo-switch" size="14" />
              </span>
            </span>
          </div>
        </template>
      </NuxtLink>

      <!-- YouTube -->
      <NuxtLink
        v-if="showYtCard"
        :to="ytCardTo"
        class="phpc-card phpc-card--yt"
        :class="ytColClass"
      >
        <div class="phpc-card__head">
          <div class="phpc-card__title">
            <span class="phpc-card__ico phpc-card__ico--yt">
              <v-icon icon="mdi-youtube" size="18" />
            </span>
            <div>
              <h3>{{ tx("panel.youtube.cardTitle") }}</h3>
              <p>{{ tx("panel.youtube.cardHint") }}</p>
            </div>
          </div>
          <img
            v-if="youtubeDash?.thumb"
            :src="youtubeDash.thumb"
            alt=""
            class="phpc-card__av"
            referrerpolicy="no-referrer"
          />
          <span
            v-else
            class="phpc-card__av phpc-card__av--fb"
            aria-hidden="true"
          >
            <v-icon icon="mdi-youtube" size="18" />
          </span>
        </div>

        <div
          v-if="ytBusy"
          class="phpc-skel"
          aria-busy="true"
          aria-label="Loading"
        >
          <i class="phpc-skel__big" />
          <i class="phpc-skel__line" />
          <div class="phpc-skel__pills"><i /><i /><i /></div>
          <div class="phpc-skel__chips"><i /><i /><i /></div>
        </div>
        <template v-else-if="youtubeDash">
          <p class="phpc-card__big phpc-card__big--yt">
            <template v-if="youtubeDash.hiddenSubs">
              {{ tx("panel.youtube.subsHidden") }}
            </template>
            <PanelCountNumber v-else :value="youtubeDash.subs" compact />
          </p>
          <p class="phpc-card__persona">
            {{ youtubeDash.title }}
            <template v-if="youtubeDash.customUrl">
              · {{ youtubeDash.customUrl }}
            </template>
          </p>
          <ul class="phpc-stats">
            <li>
              <span>{{ tx("panel.youtube.cardSubs") }}</span>
              <strong>
                {{
                  youtubeDash.hiddenSubs
                    ? "—"
                    : formatCount(youtubeDash.subs)
                }}
              </strong>
            </li>
            <li>
              <span>{{ tx("panel.youtube.cardViews") }}</span>
              <strong>{{ formatCount(youtubeDash.views) }}</strong>
            </li>
            <li>
              <span>{{ tx("panel.youtube.cardVideos") }}</span>
              <strong>{{ formatCount(youtubeDash.videos) }}</strong>
            </li>
          </ul>
          <div v-if="ytRecentShown.length" class="phpc-yt-recent">
            <p class="phpc-yt-recent__label">
              {{ tx("panel.youtube.recentPerfTitle") }}
            </p>
            <ul
              class="phpc-yt-recent__list"
              :class="{ 'phpc-yt-recent__list--wide': ytIsWide }"
            >
              <li v-for="v in ytRecentShown" :key="v.id">
                <img
                  v-if="v.thumb"
                  :src="v.thumb"
                  alt=""
                  class="phpc-yt-recent__thumb"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span
                  v-else
                  class="phpc-yt-recent__thumb phpc-yt-recent__thumb--fb"
                />
                <span class="phpc-yt-recent__title">{{ v.title }}</span>
                <strong>{{ formatCount(v.viewCount) }}</strong>
              </li>
            </ul>
          </div>
          <div class="phpc-chips">
            <span
              v-if="youtubeDash.recentAvgViews != null"
              class="phpc-chips__accent"
            >
              {{
                tx("panel.youtube.cardRecentAvg").replace(
                  "{n}",
                  formatCount(youtubeDash.recentAvgViews)
                )
              }}
            </span>
            <span v-else>{{ tx("panel.youtube.cardHint") }}</span>
          </div>
        </template>
      </NuxtLink>
    </div>

    <!-- Bağlı platformlar karşılaştırma (Steam / PSN / Xbox) -->
    <article
      v-if="showPlatformCompare"
      class="phpc-cmp"
      :class="{ 'phpc-cmp--trio': comparePlatforms.length >= 3 }"
    >
      <header class="phpc-cmp__head">
        <div class="phpc-cmp__title">
          <span class="phpc-cmp__ico" aria-hidden="true">
            <v-icon icon="mdi-compare-horizontal" size="18" />
          </span>
          <div>
            <h3>{{ tx("panel.home.compareTitle") }}</h3>
            <p>{{ tx("panel.home.compareLead") }}</p>
          </div>
        </div>
      </header>

      <div v-if="compareBusy" class="phpc-skel" aria-busy="true">
        <i class="phpc-skel__line" />
        <i class="phpc-skel__big" style="height: 0.85rem; width: 100%" />
        <i class="phpc-skel__line" />
        <i class="phpc-skel__big" style="height: 0.85rem; width: 100%" />
      </div>

      <template v-else>
        <section class="phpc-cmp__block">
          <div class="phpc-cmp__block-head">
            <div class="phpc-cmp__block-title">
              <strong>{{ tx("panel.home.compareValue") }}</strong>
              <span class="phpc-cmp__sum">
                {{ tx("panel.home.compareTotal") }}
                <b>{{ formatSteamMoney(valueCompareTotal, compareCurrency) }}</b>
              </span>
            </div>
            <span class="phpc-cmp__leader" :data-lead="valueLeader">
              {{ compareLeaderLabel(valueLeader) }}
            </span>
          </div>
          <div
            class="phpc-cmp__sides"
            :class="{
              'phpc-cmp__sides--3': valueComparePlatforms.length === 3,
              'phpc-cmp__sides--4': valueComparePlatforms.length >= 4,
            }"
          >
            <div
              v-if="compareHasSteam"
              class="phpc-cmp__side phpc-cmp__side--steam"
              :class="{ 'phpc-cmp__side--win': valueLeader === 'steam' }"
              :style="cmpOrder(valueRank, 'steam')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-steam" size="16" />
                Steam
              </span>
              <strong>
                {{
                  formatSteamMoney(steamCompareCents, compareCurrency)
                }}
              </strong>
              <em>{{ pctText(steamValuePct) }}</em>
            </div>
            <div
              v-if="compareHasEpic"
              class="phpc-cmp__side phpc-cmp__side--epic"
              :class="{ 'phpc-cmp__side--win': valueLeader === 'epic' }"
              :style="cmpOrder(valueRank, 'epic')"
            >
              <span class="phpc-cmp__plat">
                <v-icon :icon="EPIC_GAMES_ICON" size="16" />
                Epic Games
              </span>
              <strong>
                {{ formatSteamMoney(epicCompareCents, compareCurrency) }}
              </strong>
              <em>{{ pctText(epicValuePct) }}</em>
            </div>
            <div
              v-if="compareHasPsn"
              class="phpc-cmp__side phpc-cmp__side--psn"
              :class="{ 'phpc-cmp__side--win': valueLeader === 'psn' }"
              :style="cmpOrder(valueRank, 'psn')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-sony-playstation" size="16" />
                PlayStation
              </span>
              <strong>
                {{ formatSteamMoney(psnCompareCents, compareCurrency) }}
              </strong>
              <em>{{ pctText(psnValuePct) }}</em>
            </div>
            <div
              v-if="compareHasXbox"
              class="phpc-cmp__side phpc-cmp__side--xbox"
              :class="{ 'phpc-cmp__side--win': valueLeader === 'xbox' }"
              :style="cmpOrder(valueRank, 'xbox')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-microsoft-xbox" size="16" />
                Xbox
              </span>
              <strong>
                {{ formatSteamMoney(xboxCompareCents, compareCurrency) }}
              </strong>
              <em>{{ pctText(xboxValuePct) }}</em>
            </div>
          </div>
          <div class="phpc-cmp__bar" aria-hidden="true">
            <i
              v-if="compareHasSteam"
              class="phpc-cmp__bar-steam"
              :style="{ width: `${steamValuePct}%`, ...cmpOrder(valueRank, 'steam') }"
            />
            <i
              v-if="compareHasEpic"
              class="phpc-cmp__bar-epic"
              :style="{ width: `${epicValuePct}%`, ...cmpOrder(valueRank, 'epic') }"
            />
            <i
              v-if="compareHasPsn"
              class="phpc-cmp__bar-psn"
              :style="{ width: `${psnValuePct}%`, ...cmpOrder(valueRank, 'psn') }"
            />
            <i
              v-if="compareHasXbox"
              class="phpc-cmp__bar-xbox"
              :style="{ width: `${xboxValuePct}%`, ...cmpOrder(valueRank, 'xbox') }"
            />
          </div>
        </section>

        <section class="phpc-cmp__block">
          <div class="phpc-cmp__block-head">
            <div class="phpc-cmp__block-title">
              <strong>{{ tx("panel.home.compareHours") }}</strong>
              <span class="phpc-cmp__sum">
                {{ tx("panel.home.compareTotal") }}
                <b>
                  {{ hoursCompareTotal.toLocaleString(dateLocale()) }}
                  {{ tx("panel.home.compareHoursUnit") }}
                </b>
              </span>
            </div>
            <span class="phpc-cmp__leader" :data-lead="hoursLeader">
              {{ compareLeaderLabel(hoursLeader) }}
            </span>
          </div>
          <div
            class="phpc-cmp__sides"
            :class="{
              'phpc-cmp__sides--3': comparePlatforms.length === 3,
              'phpc-cmp__sides--4': comparePlatforms.length === 4,
              'phpc-cmp__sides--5': comparePlatforms.length >= 5,
            }"
          >
            <div
              v-if="compareHasSteam"
              class="phpc-cmp__side phpc-cmp__side--steam"
              :class="{ 'phpc-cmp__side--win': hoursLeader === 'steam' }"
              :style="cmpOrder(hoursRank, 'steam')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-steam" size="16" />
                Steam
              </span>
              <strong>
                {{ steamHoursTotal.toLocaleString(dateLocale()) }}
                <small>{{ tx("panel.home.compareHoursUnit") }}</small>
              </strong>
              <em>{{ pctText(steamHoursPct) }}</em>
            </div>
            <div
              v-if="compareHasEpic"
              class="phpc-cmp__side phpc-cmp__side--epic"
              :class="{ 'phpc-cmp__side--win': hoursLeader === 'epic' }"
              :style="cmpOrder(hoursRank, 'epic')"
            >
              <span class="phpc-cmp__plat">
                <v-icon :icon="EPIC_GAMES_ICON" size="16" />
                Epic Games
              </span>
              <strong>
                {{ epicHoursTotal.toLocaleString(dateLocale()) }}
                <small>{{ tx("panel.home.compareHoursUnit") }}</small>
              </strong>
              <em>{{ pctText(epicHoursPct) }}</em>
            </div>
            <div
              v-if="compareHasPsn"
              class="phpc-cmp__side phpc-cmp__side--psn"
              :class="{ 'phpc-cmp__side--win': hoursLeader === 'psn' }"
              :style="cmpOrder(hoursRank, 'psn')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-sony-playstation" size="16" />
                PlayStation
              </span>
              <strong>
                {{ psnHoursTotal.toLocaleString(dateLocale()) }}
                <small>{{ tx("panel.home.compareHoursUnit") }}</small>
              </strong>
              <em>{{ pctText(psnHoursPct) }}</em>
            </div>
            <div
              v-if="compareHasXbox"
              class="phpc-cmp__side phpc-cmp__side--xbox"
              :class="{ 'phpc-cmp__side--win': hoursLeader === 'xbox' }"
              :style="cmpOrder(hoursRank, 'xbox')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-microsoft-xbox" size="16" />
                Xbox
              </span>
              <strong>
                {{ xboxHoursTotal.toLocaleString(dateLocale()) }}
                <small>{{ tx("panel.home.compareHoursUnit") }}</small>
              </strong>
              <em>{{ pctText(xboxHoursPct) }}</em>
            </div>
            <div
              v-if="compareHasNintendo"
              class="phpc-cmp__side phpc-cmp__side--nintendo"
              :class="{ 'phpc-cmp__side--win': hoursLeader === 'nintendo' }"
              :style="cmpOrder(hoursRank, 'nintendo')"
            >
              <span class="phpc-cmp__plat">
                <v-icon icon="mdi-nintendo-switch" size="16" />
                Nintendo
              </span>
              <strong>
                {{ nintendoHoursTotal.toLocaleString(dateLocale()) }}
                <small>{{ tx("panel.home.compareHoursUnit") }}</small>
              </strong>
              <em>{{ pctText(nintendoHoursPct) }}</em>
            </div>
          </div>
          <div class="phpc-cmp__bar" aria-hidden="true">
            <i
              v-if="compareHasSteam"
              class="phpc-cmp__bar-steam"
              :style="{ width: `${steamHoursPct}%`, ...cmpOrder(hoursRank, 'steam') }"
            />
            <i
              v-if="compareHasEpic"
              class="phpc-cmp__bar-epic"
              :style="{ width: `${epicHoursPct}%`, ...cmpOrder(hoursRank, 'epic') }"
            />
            <i
              v-if="compareHasPsn"
              class="phpc-cmp__bar-psn"
              :style="{ width: `${psnHoursPct}%`, ...cmpOrder(hoursRank, 'psn') }"
            />
            <i
              v-if="compareHasXbox"
              class="phpc-cmp__bar-xbox"
              :style="{ width: `${xboxHoursPct}%`, ...cmpOrder(hoursRank, 'xbox') }"
            />
            <i
              v-if="compareHasNintendo"
              class="phpc-cmp__bar-nintendo"
              :style="{ width: `${nintendoHoursPct}%`, ...cmpOrder(hoursRank, 'nintendo') }"
            />
          </div>
        </section>

        <p class="phpc-cmp__hint">
          {{
            compareHasNintendo
              ? tx("panel.home.compareHintNintendo")
              : tx("panel.home.compareHint")
          }}
        </p>
      </template>
    </article>
  </section>
</template>

<style scoped>
.phpc {
  margin-top: 1.15rem;
}

.phpc-chips__retry {
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
  border-radius: 999px;
  padding: 0.3rem 0.65rem;
  font-size: 0.7rem;
  font-weight: 750;
  cursor: pointer;
}

.phpc-skel {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  margin-top: 0.35rem;
  min-height: 7.5rem;
}

.phpc-skel i {
  display: block;
  border-radius: 0.55rem;
  /* Parıltı yalnızca çubukların üstünde: arkada kart içinde kart gibi bir kutu görünmesin */
  background: linear-gradient(100deg, transparent 35%, rgb(var(--ink) / 0.12) 50%, transparent 65%) 120% 0 / 250% 100% no-repeat, rgb(var(--ink) / 0.1);
  animation: phpc-skel-shine 1.5s ease-in-out infinite;
}

.phpc-skel__big {
  width: min(70%, 11rem);
  height: 2.6rem;
  border-radius: 0.7rem !important;
}

.phpc-skel__line {
  width: 55%;
  height: 0.85rem;
}

.phpc-skel__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.phpc-skel__pills i {
  width: 5.2rem;
  height: 1.7rem;
  border-radius: 999px !important;
}

.phpc-skel__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.15rem;
}

.phpc-skel__chips i {
  width: 7rem;
  height: 1.4rem;
  border-radius: 999px !important;
}

@keyframes phpc-skel-shine {
  from { background-position: 120% 0, 0 0; }
  to { background-position: -60% 0, 0 0; }
}
@media (prefers-reduced-motion: reduce) { .phpc-skel i { animation: none; } }

.phpc__grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.85rem;
}

@media (min-width: 900px) {
  .phpc__grid--pair {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .phpc-card--half {
    grid-column: span 1;
  }

  .phpc-card--full {
    grid-column: 1 / -1;
  }
}

/* Görsel sıra: Steam | Epic, Xbox | PSN, YouTube */
.phpc-card--steam {
  order: 1;
}
.phpc-card--epic {
  order: 2;
}
.phpc-card--xbox {
  order: 3;
}
.phpc-card--psn {
  order: 4;
}
.phpc-card--nintendo {
  order: 5;
}
.phpc-card--yt {
  order: 6;
}

.phpc-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-height: 14.5rem;
  padding: 1.1rem 1.15rem 1.15rem;
  border-radius: 16px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
  text-decoration: none;
  color: inherit;
  box-shadow: var(--panel-card-shadow, none);
  transition:
    border-color 0.15s ease,
    transform 0.15s ease;
}

.phpc-card:hover {
  transform: translateY(-1px);
}

/* ── Platform arka planı: marka renkli ışık + ince çizgi dokusu + büyük logo filigranı ── */
.phpc-card {
  overflow: hidden;
  isolation: isolate;
  --bg-a: var(--brand-105);
  --bg-b: var(--brand-52);
}

.phpc-card--steam {
  --bg-a: 102 192 244;
  --bg-b: 27 40 56;
}
.phpc-card--epic {
  --bg-a: 167 139 250;
  --bg-b: 124 58 237;
}
.phpc-card--xbox {
  --bg-a: 74 222 128;
  --bg-b: 16 124 16;
}
.phpc-card--psn {
  --bg-a: 94 179 255;
  --bg-b: 0 55 145;
}
.phpc-card--nintendo {
  --bg-a: 230 0 18;
  --bg-b: 140 0 20;
}

/* içerik filigranın üstünde (flex çocuklarında z-index çalışır) */
.phpc-card > :not(.phpc-card__bg) {
  z-index: 1;
}

.phpc-card__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
  background:
    /* sağ üst marka ışığı */
    radial-gradient(
      70% 80% at 100% 0%,
      rgb(var(--bg-a) / 0.2),
      transparent 60%
    ),
    
    radial-gradient(
      80% 90% at 0% 100%,
      rgb(var(--bg-b) / 0.38),
      transparent 62%
    ),
    
    repeating-linear-gradient(
      135deg,
      rgb(var(--ink) / 0.028) 0 1px,
      transparent 1px 13px
    );
}

/* kenarlara vinyet: metin okunurluğu */
.phpc-card__bg::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(
    90deg,
    rgb(8 12 22 / 0.55) 0%,
    rgb(8 12 22 / 0.1) 55%,
    transparent 100%
  );
}

.phpc-card__bg .phpc-card__wm {
  position: absolute;
  right: -1.6rem;
  bottom: -2.6rem;
  color: rgb(var(--bg-a));
  opacity: 0.13;
  transform: rotate(-14deg);
  filter: drop-shadow(0 0 22px rgb(var(--bg-a) / 0.35));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 55%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 55%);
  transition:
    opacity 0.25s ease,
    transform 0.35s ease;
}

.phpc-card:hover .phpc-card__wm {
  opacity: 0.2;
  transform: rotate(-10deg) scale(1.04);
}

.panel-shell[data-theme="light"] .phpc-card__bg::after {
  background: linear-gradient(
    90deg,
    rgb(255 255 255 / 0.4),
    transparent 70%
  );
}

.panel-shell[data-theme="light"] .phpc-card__bg .phpc-card__wm {
  opacity: 0.1;
}

/* Açık temada sade beyaz kart: marka rengi yalnızca köşedeki ışık ve logoda */
.panel-shell[data-theme="light"] .phpc-card {
  border-color: var(--panel-card-border);
  background: var(--panel-card);
}

.panel-shell[data-theme="light"] .phpc-card__bg {
  background: radial-gradient(60% 80% at 100% 0%, rgb(var(--bg-a) / 0.12), transparent 65%);
}

.panel-shell[data-theme="light"] .phpc-card .phpc-card__big {
  color: var(--panel-text);
}

@media (prefers-reduced-motion: reduce) {
  .phpc-card__bg .phpc-card__wm {
    transition: none;
  }
}

.phpc-card--steam {
  border-color: rgba(102, 192, 244, 0.35);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      rgba(42, 110, 160, 0.3),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.phpc-card--psn {
  border-color: rgba(94, 179, 255, 0.35);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      rgba(0, 112, 209, 0.22),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.phpc-card--xbox {
  border-color: rgba(16, 124, 16, 0.4);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      rgba(16, 124, 16, 0.22),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.phpc-card--yt {
  border-color: rgba(255, 82, 82, 0.32);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      rgba(255, 82, 82, 0.16),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.phpc-card--yt-wide {
  min-height: 16.5rem;
}

.phpc-card--psn,
.phpc-card--epic {
  min-height: 0;
}

.phpc-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.65rem;
}

.phpc-card__title {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  min-width: 0;
}

.phpc-card__title h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 750;
  line-height: 1.2;
}

/* Steam / Xbox / PSN / Epic: başlık ikona göre dikey ortalı, kelime başları büyük */
.phpc-card--steam .phpc-card__title,
.phpc-card--xbox .phpc-card__title,
.phpc-card--psn .phpc-card__title,
.phpc-card--epic .phpc-card__title {
  align-items: center;
}

.phpc-card--steam .phpc-card__title h3,
.phpc-card--xbox .phpc-card__title h3,
.phpc-card--psn .phpc-card__title h3,
.phpc-card--epic .phpc-card__title h3 {
  text-transform: capitalize;
}

.phpc-card__title p {
  margin: 0.25rem 0 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--panel-muted, #94a3b8);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.phpc-card__ico {
  display: inline-flex;
  width: 2.15rem;
  height: 2.15rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: var(--panel-icon-bg, rgb(16 185 129 / 0.12));
  color: var(--panel-accent, #69f0ae);
  border: 1px solid var(--panel-icon-border, rgb(16 185 129 / 0.28));
}

.phpc-card__ico--steam {
  background: rgba(102, 192, 244, 0.16);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  border-color: rgba(102, 192, 244, 0.35);
}

.phpc-card__ico--psn {
  background: rgba(0, 112, 209, 0.18);
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
  border-color: rgba(94, 179, 255, 0.35);
}

.phpc-card__ico--xbox {
  background: rgba(16, 124, 16, 0.2);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
  border-color: rgba(16, 124, 16, 0.4);
}

.phpc-card__ico--yt {
  background: rgba(255, 82, 82, 0.16);
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
  border-color: rgba(255, 82, 82, 0.3);
}

.phpc-card__head-end {
  display: flex;
  align-items: flex-start;
  gap: 0.45rem;
  flex-shrink: 0;
}

.phpc-card__av {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.14);
  flex-shrink: 0;
}

.phpc-card__av--fb,
.phpc-card__av--steam-fb,
.phpc-card__av--psn-fb,
.phpc-card__av--xbox-fb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.phpc-card__av--fb {
  background: rgba(255, 82, 82, 0.18);
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.phpc-card__av--steam-fb {
  background: rgba(102, 192, 244, 0.18);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.phpc-card__av--psn-fb {
  background: rgba(94, 179, 255, 0.18);
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.phpc-card__av--xbox-fb {
  background: rgba(16, 124, 16, 0.2);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.phpc-card__big {
  margin: 0.35rem 0 0;
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(2.4rem, 6vw, 3.6rem);
  font-weight: 900;
  letter-spacing: -0.06em;
  line-height: 0.95;
  font-variant-numeric: tabular-nums;
}

.phpc-money-glyph {
  margin-right: 0.08em;
  font-size: 0.72em;
  font-weight: 800;
  opacity: 0.92;
}

.phpc-card__big--steam {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.phpc-card__big--psn {
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.phpc-card__big--xbox {
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
}

.phpc-card__big--yt {
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.phpc-card__persona {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.phpc-stats {
  list-style: none;
  margin: 0.35rem 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.phpc-stats li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.32rem 0.6rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  background: color-mix(in srgb, var(--panel-soft, #1a2333) 70%, transparent);
}

.phpc-stats span {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.62rem;
  font-weight: 750;
  line-height: 1;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.phpc-stats strong {
  font-size: 0.82rem;
  line-height: 1;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--panel-text, #e8eef7);
}

.phpc-stats__save strong {
  color: var(--panel-accent, #69f0ae);
}

.phpc-yt-recent {
  margin-top: 0.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.phpc-yt-recent__label {
  margin: 0;
  font-size: 0.68rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.phpc-yt-recent__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.phpc-yt-recent__list--wide {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr));
  gap: 0.55rem;
}

.phpc-yt-recent__list li {
  display: grid;
  grid-template-columns: 2.4rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
}

.phpc-yt-recent__list--wide li {
  grid-template-columns: 5.5rem minmax(0, 1fr) auto;
  padding: 0.4rem;
  border-radius: 0.65rem;
  border: 1px solid rgba(255, 82, 82, 0.16);
  background: rgba(255, 82, 82, 0.05);
}

.phpc-yt-recent__thumb {
  width: 2.4rem;
  height: 1.35rem;
  border-radius: 0.3rem;
  object-fit: cover;
  background: color-mix(in srgb, #1a2333 var(--dk), #fff);
  border: 1px solid rgb(var(--ink) / 0.08);
}

.phpc-yt-recent__list--wide .phpc-yt-recent__thumb {
  width: 5.5rem;
  height: 3.1rem;
  border-radius: 0.45rem;
}

.phpc-yt-recent__thumb--fb {
  display: block;
  background: linear-gradient(
    135deg,
    rgba(255, 82, 82, 0.35),
    rgba(255, 82, 82, 0.08)
  );
}

.phpc-yt-recent__title {
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--panel-text, #e8eef7);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.phpc-yt-recent__list--wide .phpc-yt-recent__title {
  font-size: 0.8rem;
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.phpc-yt-recent__list strong {
  font-size: 0.72rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.phpc-chips {
  margin-top: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  padding-top: 0.35rem;
}

.phpc-chips span {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  background: color-mix(in srgb, var(--panel-soft, #1a2333) 55%, transparent);
  color: var(--panel-muted, #94a3b8);
  font-size: 0.7rem;
  font-weight: 700;
  line-height: 1.25;
}

.phpc-chips__accent {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent) !important;
  color: var(--panel-accent, #69f0ae) !important;
}

.phpc-chips__hint {
  flex-basis: 100%;
  border: 0 !important;
  background: transparent !important;
  color: var(--panel-muted, #94a3b8) !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  font-weight: 650 !important;
}

.phpc-fx {
  display: inline-flex;
  padding: 0.12rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  background: var(--panel-soft, #1a2333);
  gap: 0.08rem;
  flex-shrink: 0;
}

.phpc-fx__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  border: 0;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  padding: 0.26rem 0.5rem;
  border-radius: 999px;
  cursor: pointer;
}

.phpc-fx__glyph {
  font-size: 0.85em;
  font-weight: 900;
}

.phpc-fx__btn--on {
  background: var(--panel-accent, #69f0ae);
  color: var(--panel-accent-ink, #062015);
}

.phpc-fx__btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.phpc-total {
  position: relative;
  overflow: hidden;
  margin-top: 0.85rem;
  padding: 1.25rem 1.25rem 1.15rem;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, color-mix(in srgb, #69f0ae var(--gk), var(--gb)) 32%, transparent);
  background:
    radial-gradient(
      90% 70% at 10% 0%,
      color-mix(in srgb, rgba(105, 240, 174, 0.16) var(--gk), rgb(37 99 235 / 0.16)),
      transparent 55%
    ),
    radial-gradient(
      70% 60% at 100% 20%,
      color-mix(in srgb, rgba(52, 211, 153, 0.1) var(--gk), rgb(37 99 235 / 0.1)),
      transparent 50%
    ),
    var(--panel-card, #0c1220);
}

.phpc-total__glow {
  pointer-events: none;
  position: absolute;
  inset: auto -20% -40% 40%;
  height: 70%;
  background: radial-gradient(
    closest-side,
    color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12)),
    transparent 70%
  );
}

.phpc-total__head {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}

.phpc-total__title {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  min-width: 0;
}

.phpc-total__title h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}

.phpc-total__title p {
  margin: 0.28rem 0 0;
  font-size: 0.76rem;
  line-height: 1.4;
  color: var(--panel-muted, #94a3b8);
}

.phpc-total__ico {
  display: inline-flex;
  width: 2.35rem;
  height: 2.35rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 12px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.14) var(--gk), rgb(37 99 235 / 0.14));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
}

.phpc-total__big {
  position: relative;
  z-index: 1;
  margin: 0;
  font-size: clamp(1.85rem, 5vw, 2.55rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  line-height: 1.05;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.phpc-total__parts {
  position: relative;
  z-index: 1;
  list-style: none;
  margin: 0.95rem 0 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.5rem;
}

.phpc-total__part {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.65rem 0.75rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(148, 163, 184, 0.14);
  background: color-mix(in srgb, var(--panel-soft, #1a2333) 72%, transparent);
}

.phpc-total__part-label {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.72rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.phpc-total__part strong {
  font-size: 1.05rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--panel-text, #e8eef7);
}

.phpc-total__part[data-plat="steam"] strong {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.phpc-total__part[data-plat="psn"] strong {
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.phpc-total__part[data-plat="xbox"] strong {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}

.phpc-total__hint {
  position: relative;
  z-index: 1;
  margin: 0.85rem 0 0;
  font-size: 0.72rem;
  line-height: 1.45;
  color: var(--panel-muted, #64748b);
}

.phpc-total__part[data-plat="epic"] strong {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

/* Compact toplam (en üstte) */
.phpc-total--compact {
  margin: 0 0 0.85rem;
  padding: 0.8rem 1rem 0.85rem;
  border-radius: 16px;
}

.phpc-total__row {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem 1rem;
}

.phpc-total--compact .phpc-total__title h3 {
  font-size: 0.9rem;
}

.phpc-total--compact .phpc-total__title p {
  margin-top: 0.15rem;
  font-size: 0.68rem;
  line-height: 1.3;
}

.phpc-total--compact .phpc-total__ico {
  width: 2.1rem;
  height: 2.1rem;
}

.phpc-total__end {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-left: auto;
}

.phpc-total--compact .phpc-total__big {
  font-size: clamp(2.4rem, 11vw, 2.8rem);
}

.phpc-total__skel {
  width: 9rem;
  height: 2rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, var(--panel-soft, #1a2333) 80%, #334155);
  animation: phpc-total-pulse 1.2s ease-in-out infinite;
}

@keyframes phpc-total-pulse {
  50% {
    opacity: 0.5;
  }
}

.phpc-total--compact .phpc-total__parts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.65rem 0 0;
}

.phpc-total--compact .phpc-total__part {
  flex-direction: row;
  align-items: center;
  gap: 0.45rem;
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
}

.phpc-total--compact .phpc-total__part strong {
  font-size: 0.82rem;
}

/* Geniş ekranda toplam, kartın sağında bütün yüksekliği kullanır */
@media (min-width: 760px) {
  .phpc-total--compact {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    column-gap: 1.5rem;
  }

  .phpc-total--compact .phpc-total__row {
    display: contents;
  }

  .phpc-total--compact .phpc-total__title {
    position: relative;
    z-index: 1;
  }

  .phpc-total--compact .phpc-total__end {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
  }

  .phpc-total--compact .phpc-total__big {
    font-size: clamp(2.8rem, 4.6vw, 4.2rem);
    line-height: 1;
  }
}

@media (max-width: 599px) {
  .phpc-total__end {
    width: 100%;
    justify-content: space-between;
  }
}

/* Epic Games */
.phpc-card--epic {
  border-color: rgba(167, 139, 250, 0.32);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      rgba(139, 92, 246, 0.16),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.phpc-card__ico--epic {
  background: rgba(139, 92, 246, 0.16);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  border-color: rgba(167, 139, 250, 0.35);
}

.phpc-card__av--epic-fb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(139, 92, 246, 0.16);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

.phpc-card__big--epic {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

/* Nintendo */
.phpc-card--nintendo {
  border-color: rgba(230, 0, 18, 0.35);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      rgba(230, 0, 18, 0.18),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}
.phpc-card--nintendo .phpc-card__title {
  align-items: center;
}
.phpc-card--nintendo .phpc-card__title h3 {
  text-transform: capitalize;
}
.phpc-card__ico--nintendo {
  background: rgba(230, 0, 18, 0.16);
  color: color-mix(in oklab, #ff6b7a var(--ck), #ab243c);
  border-color: rgba(230, 0, 18, 0.4);
}
.phpc-card__av--nintendo-fb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(230, 0, 18, 0.16);
  color: color-mix(in oklab, #ff6b7a var(--ck), #ab243c);
}
.phpc-card__big--nintendo {
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  line-height: 1;
}
.phpc-card__big--nintendo .phpc-card__big-num {
  display: block;
  letter-spacing: -0.06em;
}
.phpc-card__big--nintendo .phpc-card__unit {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  opacity: 0.7;
  color: color-mix(in oklab, #ffb3bb var(--ck), #914551);
}
.phpc-card__unit {
  font-size: 0.85rem;
  font-weight: 700;
  opacity: 0.75;
}
.phpc-nintendo-highlights {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.45rem;
  margin-top: 0.55rem;
}
.phpc-nintendo-chip {
  display: grid;
  gap: 0.18rem;
  min-width: 0;
  padding: 0.45rem 0.55rem 0.5rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(230, 0, 18, 0.28);
  background: rgba(230, 0, 18, 0.1);
}
.phpc-nintendo-chip__label {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941);
}
.phpc-nintendo-chip__title {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 800;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.phpc-nintendo-chip__meta {
  font-style: normal;
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}
@media (max-width: 420px) {
  .phpc-nintendo-highlights {
    grid-template-columns: 1fr;
  }
}
.phpc-nintendo-recent {
  display: flex;
  gap: 0.4rem;
  margin-top: 0.35rem;
}
.phpc-nintendo-recent__item {
  display: block;
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 0.55rem;
  overflow: hidden;
  border: 1px solid rgb(var(--ink) / 0.14);
  background: rgb(var(--shade) / calc(0.25 * var(--sh)));
  flex: none;
}
.phpc-nintendo-recent__item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.phpc-nintendo-recent__ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #ff6b7a var(--ck), #ab243c);
}

.phpc-cmp {
  margin-top: 0.85rem;
  padding: 1.15rem 1.2rem 1.25rem;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, #a78bfa 28%, transparent);
  background:
    radial-gradient(
      100% 80% at 0% 0%,
      rgba(102, 192, 244, 0.1),
      transparent 45%
    ),
    radial-gradient(
      90% 70% at 100% 0%,
      rgba(0, 112, 209, 0.14),
      transparent 50%
    ),
    var(--panel-card, #0c1220);
}

.phpc-cmp__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.phpc-cmp__title {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  min-width: 0;
}

.phpc-cmp__title h3 {
  margin: 0;
  font-size: 0.98rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.phpc-cmp__title p {
  margin: 0.25rem 0 0;
  font-size: 0.76rem;
  line-height: 1.4;
  color: var(--panel-muted, #94a3b8);
}

.phpc-cmp__ico {
  display: inline-flex;
  width: 2.15rem;
  height: 2.15rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: rgba(167, 139, 250, 0.16);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  border: 1px solid rgba(167, 139, 250, 0.35);
}

.phpc-cmp__block {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.phpc-cmp__block + .phpc-cmp__block {
  margin-top: 1.15rem;
  padding-top: 1.05rem;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
}

.phpc-cmp__block-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.phpc-cmp__block-head strong {
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: -0.01em;
}

.phpc-cmp__leader {
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  border: 1px solid rgba(148, 163, 184, 0.22);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}

.phpc-cmp__leader[data-lead="steam"] {
  border-color: rgba(102, 192, 244, 0.45);
  background: rgba(102, 192, 244, 0.12);
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.phpc-cmp__leader[data-lead="psn"] {
  border-color: rgba(94, 179, 255, 0.45);
  background: rgba(0, 112, 209, 0.16);
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.phpc-cmp__leader[data-lead="xbox"] {
  border-color: rgba(16, 185, 129, 0.5);
  background: rgba(16, 185, 129, 0.14);
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}

.phpc-cmp__leader[data-lead="nintendo"] {
  border-color: rgba(230, 0, 18, 0.5);
  background: rgba(230, 0, 18, 0.14);
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941);
}

.phpc-cmp__leader[data-lead="tie"] {
  border-color: rgba(167, 139, 250, 0.4);
  background: rgba(167, 139, 250, 0.12);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

.phpc-cmp__sides {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
}

.phpc-cmp__sides--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.phpc-cmp__sides--4 {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.phpc-cmp__sides--5 {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}

@media (max-width: 1100px) {
  .phpc-cmp__sides--5 {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .phpc-cmp__sides--4,
  .phpc-cmp__sides--5 {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.phpc-cmp__side {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.65rem 0.75rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(148, 163, 184, 0.14);
  background: color-mix(in srgb, var(--panel-soft, #1a2333) 70%, transparent);
}

.phpc-cmp__side--win {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
}

.phpc-cmp__side--steam.phpc-cmp__side--win {
  border-color: rgba(102, 192, 244, 0.45);
  background: rgba(102, 192, 244, 0.08);
}

.phpc-cmp__side--psn.phpc-cmp__side--win {
  border-color: rgba(94, 179, 255, 0.45);
  background: rgba(0, 112, 209, 0.1);
}

.phpc-cmp__side--epic.phpc-cmp__side--win {
  border-color: rgba(167, 139, 250, 0.5);
  background: rgba(167, 139, 250, 0.1);
}

.phpc-cmp__side--nintendo.phpc-cmp__side--win {
  border-color: rgba(230, 0, 18, 0.5);
  background: rgba(230, 0, 18, 0.1);
}

.phpc-cmp__side.phpc-cmp__side--epic strong {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

.phpc-cmp__side.phpc-cmp__side--nintendo strong {
  color: color-mix(in oklab, #ff8a95 var(--ck), #a92941);
}

.phpc-cmp__bar-epic {
  background: linear-gradient(90deg, #6d28d9, #a78bfa);
}

.phpc-cmp__bar-nintendo {
  background: linear-gradient(90deg, #b00010, #e60012);
}

.phpc-cmp__legend--epic i {
  background: #a78bfa;
}

.phpc-cmp__legend--nintendo i {
  background: #e60012;
}

.phpc-cmp__side--xbox.phpc-cmp__side--win {
  border-color: rgba(16, 185, 129, 0.5);
  background: rgba(16, 185, 129, 0.1);
}

.phpc-cmp__plat {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.72rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.phpc-cmp__side strong {
  font-size: clamp(1.15rem, 3vw, 1.45rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  font-variant-numeric: tabular-nums;
  color: var(--panel-text, #e8eef7);
}

.phpc-cmp__side strong small {
  margin-left: 0.2rem;
  font-size: 0.65em;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.phpc-cmp__side em {
  font-style: normal;
  font-size: 0.72rem;
  font-weight: 800;
  color: var(--panel-muted, #64748b);
}

.phpc-cmp__side--steam strong {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.phpc-cmp__side--psn strong {
  color: color-mix(in oklab, #5eb3ff var(--ck), #0664a5);
}

.phpc-cmp__side--xbox strong {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}

.phpc-cmp__bar {
  display: flex;
  height: 0.78rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
}

.phpc-cmp__bar i {
  display: block;
  height: 100%;
  min-width: 0;
  transition: width 0.35s ease;
}

.phpc-cmp__bar-steam {
  background: linear-gradient(90deg, color-mix(in srgb, #1b2838 var(--dk), #fff), #66c0f4);
}

.phpc-cmp__bar-psn {
  background: linear-gradient(90deg, #0070d1, #5eb3ff);
}

.phpc-cmp__bar-xbox {
  background: linear-gradient(90deg, #047857, #34d399);
}

.phpc-cmp__legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
  font-size: 0.7rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.phpc-cmp__legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.phpc-cmp__legend i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
}

.phpc-cmp__legend--steam i {
  background: #66c0f4;
}

.phpc-cmp__legend--psn i {
  background: #5eb3ff;
}

.phpc-cmp__legend--xbox i {
  background: #34d399;
}

.phpc-cmp__total {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--panel-text, #e2e8f0);
  font-weight: 850;
}

.phpc-cmp__block-title {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.35rem 0.75rem;
}

.phpc-cmp__sum {
  font-size: 0.74rem;
  font-weight: 650;
  color: var(--panel-muted, #94a3b8);
}

.phpc-cmp__sum b {
  margin-left: 0.15rem;
  color: var(--panel-text, #e2e8f0);
  font-weight: 850;
  font-variant-numeric: tabular-nums;
}

.phpc-cmp__hint {
  margin: 0.95rem 0 0;
  font-size: 0.72rem;
  line-height: 1.45;
  color: var(--panel-muted, #64748b);
}

@media (max-width: 720px) {
  .phpc-cmp__sides,
  .phpc-cmp__sides--3,
  .phpc-cmp__sides--4,
  .phpc-cmp__sides--5 {
    grid-template-columns: 1fr;
  }
}

/* Mobil: kütüphane değeri kartları sadeleşir (Steam / Xbox / PlayStation) */
@media (max-width: 599px) {
  .phpc-card--steam .phpc-card__title p,
  .phpc-card--xbox .phpc-card__title p,
  .phpc-card--psn .phpc-card__title p {
    display: none;
  }

  .phpc-card--steam .phpc-card__title,
  .phpc-card--xbox .phpc-card__title,
  .phpc-card--psn .phpc-card__title {
    align-items: center;
  }

  .phpc-card--steam .phpc-card__head-end,
  .phpc-card--xbox .phpc-card__head-end,
  .phpc-card--psn .phpc-card__head-end {
    align-items: center;
  }

  .phpc-card--steam .phpc-card__av,
  .phpc-card--xbox .phpc-card__av,
  .phpc-card--psn .phpc-card__av {
    width: 2.1rem;
    height: 2.1rem;
  }

  /* Pill yığını yerine düzenli 2×2 hücre ızgarası */
  .phpc-card--steam .phpc-stats,
  .phpc-card--xbox .phpc-stats,
  .phpc-card--psn .phpc-stats {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
  }

  .phpc-card--steam .phpc-stats li,
  .phpc-card--xbox .phpc-stats li,
  .phpc-card--psn .phpc-stats li {
    flex-direction: column;
    align-items: flex-start;
    gap: 0.1rem;
    padding: 0.45rem 0.65rem;
    border-radius: 0.75rem;
    min-width: 0;
  }

  .phpc-card--steam .phpc-stats strong,
  .phpc-card--xbox .phpc-stats strong,
  .phpc-card--psn .phpc-stats strong {
    font-size: 0.9rem;
  }

  .phpc-card--steam .phpc-chips span,
  .phpc-card--xbox .phpc-chips span,
  .phpc-card--psn .phpc-chips span {
    font-size: 0.66rem;
    padding: 0.22rem 0.55rem;
  }
}
</style>
