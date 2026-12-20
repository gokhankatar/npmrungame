import { sharedFetch } from "~/utils/common/sharedFetch";
import { useUserProfile } from "~/composables/auth/useUserProfile";

export type SteamGame = {
  appId: number;
  name: string;
  playtimeForeverMin: number;
  playtime2WeeksMin: number;
  lastPlayed?: number;
  iconUrl: string | null;
  capsuleUrl: string;
  headerUrl: string;
  /** Sırayla denenecek kapaklar (store hash + CDN + icon) */
  coverUrls?: string[];
};

export type SteamAchProgress = {
  unlocked: number;
  total: number;
  completionPct: number;
  isComplete: boolean;
  status: "ready" | "none";
};

export type SteamAchievementRow = {
  apiName: string;
  achieved: boolean;
  unlockTime: number;
  displayName: string;
  description: string;
  icon: string | null;
  iconGray: string | null;
  hidden: boolean;
};

export const STEAM_MIN_PLAY_MINUTES = 60;

/** Aynı anda birden fazla owned-games isteğini tekilleştir */
let ownedGamesInflight: Promise<{
  games: SteamGame[];
  gameCount: number;
  totalPlaytimeMin: number;
} | null> | null = null;

export function steamHours(min: number) {
  if (!min) return "0";
  const h = min / 60;
  return h >= 100 ? Math.round(h).toString() : h.toFixed(1);
}

export function steamHeaderUrl(appId: number | string) {
  return `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;
}

/** Panel genelinde paylaşılan Steam kütüphane + başarım özeti */
export function useSteamHub() {
  const { user } = useUserProfile();

  const steamId = computed(() => String(user.value?.steamId || "").trim());
  const steamLinked = computed(() => /^\d{17}$/.test(steamId.value));

  const library = useState<SteamGame[]>("steam-hub-library", () => []);
  const gameCount = useState<number>("steam-hub-game-count", () => 0);
  const totalPlaytimeMin = useState<number>("steam-hub-playtime", () => 0);
  const progressByApp = useState<Record<number, SteamAchProgress>>(
    "steam-hub-progress",
    () => ({})
  );
  const progressScanning = useState<boolean>("steam-hub-scanning", () => false);
  const libraryLoaded = useState<boolean>("steam-hub-loaded", () => false);

  const progressGen = useState<number>("steam-hub-progress-gen", () => 0);

  const playedLibrary = computed(() =>
    library.value.filter((g) => g.playtimeForeverMin >= STEAM_MIN_PLAY_MINUTES)
  );

  const underOneHourCount = computed(
    () =>
      library.value.filter((g) => g.playtimeForeverMin < STEAM_MIN_PLAY_MINUTES)
        .length
  );

  const platinumCount = computed(
    () => Object.values(progressByApp.value).filter((p) => p.isComplete).length
  );

  function getProgress(appId: number): SteamAchProgress | null {
    return progressByApp.value[appId] || null;
  }

  function findGame(appId: number): SteamGame | undefined {
    return library.value.find((g) => g.appId === appId);
  }

  /**
   * Oynanan oyunların başarım özeti. Eskiden oyun başına bir istek atılıyordu
   * (~40 istek, her panel açılışında); artık 120'lik gruplarla toplu uç
   * kullanılıyor ve sonuç sunucuda Redis'te saklanıyor.
   */
  async function scanAchievementProgress(games: SteamGame[]) {
    const gen = progressGen.value + 1;
    progressGen.value = gen;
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
        if (gen !== progressGen.value) return;
        const next = { ...progressByApp.value };
        for (const g of part) {
          const r = data[String(g.appId)];
          next[g.appId] =
            r && r.total > 0
              ? { ...r, status: "ready" }
              : {
                  unlocked: 0,
                  total: 0,
                  completionPct: 0,
                  isComplete: false,
                  status: "none",
                };
        }
        progressByApp.value = next;
      }
    } finally {
      if (gen === progressGen.value) progressScanning.value = false;
    }
  }

  async function loadOwnedGames(force = false) {
    if (!steamLinked.value) return null;
    if (!force && libraryLoaded.value && library.value.length) {
      return {
        games: library.value,
        gameCount: gameCount.value,
        totalPlaytimeMin: totalPlaytimeMin.value,
      };
    }
    if (!force && ownedGamesInflight) {
      return ownedGamesInflight;
    }

    const req = (async () => {
      const ownedRes = await sharedFetch<{
        success: boolean;
        data: {
          gameCount: number;
          totalPlaytimeMin: number;
          games: SteamGame[];
        };
      }>("/api/steam/owned-games", {
        query: {
          steamId: steamId.value,
          ...(force ? { fresh: "1" } : {}),
        },
      }, { force: !!force });

      const games = ownedRes?.data?.games || [];
      library.value = games;
      gameCount.value = ownedRes?.data?.gameCount || games.length;
      totalPlaytimeMin.value = ownedRes?.data?.totalPlaytimeMin || 0;
      // Boş cevap = privacy/API glitch → loaded sayma ki sonraki deneme tekrar çeksin
      libraryLoaded.value = games.length > 0;
      return ownedRes?.data
        ? {
            games,
            gameCount: gameCount.value,
            totalPlaytimeMin: totalPlaytimeMin.value,
          }
        : null;
    })();

    ownedGamesInflight = req;
    try {
      return await req;
    } finally {
      if (ownedGamesInflight === req) ownedGamesInflight = null;
    }
  }

  async function ensureProgressScan(force = false) {
    await loadOwnedGames(force);
    const toScan = playedLibrary.value;
    if (!toScan.length) return;
    // Tarama zaten sürüyorsa veya yeterli özet varsa tekrar başlatma
    if (!force && progressScanning.value) return;
    if (
      !force &&
      Object.keys(progressByApp.value).length >= Math.max(1, toScan.length * 0.4)
    ) {
      return;
    }
    progressByApp.value = {};
    await scanAchievementProgress(toScan);
  }

  function setProgressFromDetail(
    appId: number,
    data: {
      unlocked: number;
      total: number;
      completionPct: number;
      isComplete: boolean;
    }
  ) {
    if (!data.total) return;
    progressByApp.value = {
      ...progressByApp.value,
      [appId]: {
        unlocked: data.unlocked,
        total: data.total,
        completionPct: data.completionPct,
        isComplete: data.isComplete,
        status: "ready",
      },
    };
  }

  return {
    steamId,
    steamLinked,
    library,
    gameCount,
    totalPlaytimeMin,
    progressByApp,
    progressScanning,
    libraryLoaded,
    playedLibrary,
    underOneHourCount,
    platinumCount,
    getProgress,
    findGame,
    loadOwnedGames,
    ensureProgressScan,
    scanAchievementProgress,
    setProgressFromDetail,
  };
}
