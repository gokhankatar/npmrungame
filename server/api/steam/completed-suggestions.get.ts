import { evaluateCompletion } from "~/utils/games/completion";
import { cached, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import { steamFinale } from "../../utils/modules/achievements/finaleAchievement";
import { gameFacts, steamToIgdb } from "../../utils/modules/library/timeToBeat";
import {
  fetchSteamStoreHeader,
  requireSteamId,
  steamCoverCandidates,
  steamGet,
  steamHeaderUrl,
} from "../../utils/integrations/steam/steamApi";
import {
  scoreCompletedCandidate,
  type CompletedSignalReason,
} from "../../utils/integrations/steam/steamCompletedSignals";

type OwnedGamesResponse = {
  response?: {
    games?: Array<{
      appid: number;
      name?: string;
      playtime_forever?: number;
      rtime_last_played?: number;
      img_icon_url?: string;
    }>;
  };
};

type AchievementsResponse = {
  playerstats?: {
    steamID?: string;
    gameName?: string;
    success?: boolean;
    achievements?: Array<{
      apiname: string;
      achieved: number;
      unlocktime: number;
      /** Dil istendiğinde gelir */
      name?: string;
    }>;
    error?: string;
  };
};

export type CompletedSuggestion = {
  appId: number;
  name: string;
  completionPct: number;
  unlocked: number;
  total: number;
  isComplete: boolean;
  playtimeForeverMin: number;
  lastPlayed: number;
  /** Tahmini bitirme anı (unix sn): bitiş başarımı, yoksa son açılan başarım; bilinmiyorsa 0 */
  finishedAt: number;
  storyAchievement: string | null;
  reasons: CompletedSignalReason[];
  score: number;
  cover_image: string;
  background_image: string;
  headerUrl: string;
  coverUrls: string[];
};

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R | null>
): Promise<R[]> {
  const out: R[] = [];
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      const item = items[idx]!;
      const row = await fn(item);
      if (row) out.push(row);
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return out;
}

/** Daha az başarımı olan oyunda (ör. CS2: tek başarım) "%100" bitirme anlamına gelmez */
const MIN_ACHIEVEMENTS = 5;
/** Süre ortalamasının dayandığı en az oyuncu (otomatik bitirmeyle aynı) */
const MIN_SAMPLES = 2;
/** Tek taramada yapay zekâya sorulacak yeni oyun; kalanlar sonraki taramada */
const ASK_MAX = 4;
const TTL_SEC = 900; // 15 dk — achievement tarama pahalı

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const steamId = requireSteamId(query.steamId);
  const fresh = wantsFresh(query as Record<string, unknown>);

  const excludeRaw = String(query.excludeAppIds || "").trim();
  const exclude = new Set(
    excludeRaw
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => n > 0)
  );

  const limit = Math.min(
    24,
    Math.max(1, Number(query.limit || 12) || 12)
  );
  const scanCap = Math.min(
    48,
    Math.max(12, Number(query.scan || 36) || 36)
  );

  try {
    const { data: scored, cache } = await cached(
      cacheKeys.steamCompletedSuggest(steamId),
      TTL_SEC,
      async () => {
    const owned = await steamGet<OwnedGamesResponse>(
      "/IPlayerService/GetOwnedGames/v0001/",
      {
        steamid: steamId,
        include_appinfo: true,
        include_played_free_games: true,
      }
    );

    const pool = (owned.response?.games || [])
      .map((g) => ({
        appId: Number(g.appid || 0),
        name: g.name || `App ${g.appid}`,
        playtimeForeverMin: g.playtime_forever || 0,
        lastPlayed: g.rtime_last_played || 0,
        iconHash: g.img_icon_url || "",
      }))
      .filter((g) => g.appId > 0)
      // En az ~45 dk — boş / hiç açılmamışları ele
      .filter((g) => g.playtimeForeverMin >= 45)
      .sort(
        (a, b) =>
          b.lastPlayed - a.lastPlayed ||
          b.playtimeForeverMin - a.playtimeForeverMin
      )
      .slice(0, scanCap);

    if (!pool.length) {
      return {
        scanned: 0,
        suggestions: [] as CompletedSuggestion[],
        emptyMessage: "Taranacak Steam oyunu yok (süre / gizlilik).",
      };
    }

    const steamMap = await steamToIgdb(pool.map((g) => g.appId)).catch(() => new Map<number, number>());
    const times = await gameFacts([...steamMap.values()].filter((id) => id > 0)).catch(() => new Map() as Awaited<ReturnType<typeof gameFacts>>);
    let asked = 0;

    const suggestions = await mapPool(pool, 5, async (game) => {
      const player = await steamGet<AchievementsResponse>(
        "/ISteamUserStats/GetPlayerAchievements/v0001/",
        { steamid: steamId, appid: game.appId, l: "turkish" }
      ).catch(() => null);

      const stats = player?.playerstats;
      if (!stats || stats.success === false) return null;

      const raw = stats.achievements || [];
      if (raw.length < MIN_ACHIEVEMENTS) return null;

      const unlockedRows = raw.filter((a) => a.achieved === 1);
      const unlocked = unlockedRows.length;
      const total = raw.length;
      const completionPct = total ? Math.round((unlocked / total) * 100) : 0;
      const isComplete = total > 0 && unlocked === total;

      // Bitiş başarımı belliyse karar odur; değilse ana hikâye süresi dolmuş olmalı
      let finale = await steamFinale(steamId, game.appId, game.name, { ask: false, rows: raw });
      if (!finale && asked < ASK_MAX) {
        asked++;
        finale = await steamFinale(steamId, game.appId, game.name, { rows: raw, timeout: 12_000 });
      }
      const facts = times.get(steamMap.get(game.appId) || 0);
      const ratio = facts ? evaluateCompletion({ minutes: game.playtimeForeverMin, ttb: facts.ttb, kind: facts.kind }).ratios.main : null;
      const timeDone = !finale?.known && (ratio ?? 0) >= 1 && (facts?.ttb?.count || 0) >= MIN_SAMPLES;
      const storyAchievement = finale?.done ? unlockedRows.find((a) => a.apiname === finale.name)?.name || finale.name : null;
      const storyUnlockTime = finale?.at ? Math.round(finale.at / 1000) : 0;

      const { score, reasons } = scoreCompletedCandidate({
        completionPct,
        isComplete,
        storyUnlocked: Boolean(finale?.done),
        timeDone,
        playtimeForeverMin: game.playtimeForeverMin,
        lastPlayed: game.lastPlayed || storyUnlockTime,
      });

      if (!reasons.length) return null;

      const storeHeader = await fetchSteamStoreHeader(game.appId).catch(
        () => null
      );
      const covers = steamCoverCandidates(game.appId, {
        iconHash: game.iconHash,
        storeHeaderUrl: storeHeader,
      });
      const header =
        storeHeader ||
        covers.find((u) => u.includes("header")) ||
        steamHeaderUrl(game.appId);
      const portrait =
        covers.find((u) => u.includes("library_600x900")) ||
        storeHeader ||
        header;

      return {
        appId: game.appId,
        name: stats.gameName || game.name,
        completionPct,
        unlocked,
        total,
        isComplete,
        playtimeForeverMin: game.playtimeForeverMin,
        lastPlayed: game.lastPlayed || 0,
        finishedAt:
          storyUnlockTime ||
          unlockedRows.reduce((m, a) => Math.max(m, a.unlocktime || 0), 0),
        storyAchievement,
        reasons,
        score,
        cover_image: portrait,
        background_image: header,
        headerUrl: header,
        coverUrls: covers,
      } satisfies CompletedSuggestion;
    });

    suggestions.sort((a, b) => b.score - a.score || b.lastPlayed - a.lastPlayed);

    return {
      scanned: pool.length,
      suggestions,
      emptyMessage: null as string | null,
    };
      },
      { fresh }
    );

    const suggestions = (scored.suggestions || [])
      .filter((s) => !exclude.has(s.appId))
      .slice(0, limit);

    setHeader(event, "X-Cache", cache);

    if (!scored.scanned && scored.emptyMessage) {
      return {
        success: true,
        data: { scanned: 0, suggestions: [] as CompletedSuggestion[] },
        message: scored.emptyMessage,
      };
    }

    return {
      success: true,
      data: {
        scanned: scored.scanned,
        suggestions,
      },
    };
  } catch (error: any) {
    const status = Number(error?.statusCode || 0);
    if (status === 401 || status === 403) throw error;
    return {
      success: false,
      data: { scanned: 0, suggestions: [] as CompletedSuggestion[] },
      message:
        error?.data?.message ||
        error?.message ||
        "Steam bitirme önerileri alınamadı.",
    };
  }
});
