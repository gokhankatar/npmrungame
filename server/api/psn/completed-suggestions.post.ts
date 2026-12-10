import {
  fetchPsnTitles,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/psnApi";
import {
  scoreCompletedCandidate,
  type CompletedSignalReason,
} from "../../utils/steamCompletedSignals";

type TrophyBag = {
  bronze?: number;
  silver?: number;
  gold?: number;
  platinum?: number;
};

export type PsnCompletedSuggestion = {
  platform: "psn";
  npCommunicationId: string;
  name: string;
  completionPct: number;
  unlocked: number;
  total: number;
  isComplete: boolean;
  hasPlatinum: boolean;
  playtimeForeverMin: number;
  lastPlayed: number;
  storyAchievement: string | null;
  reasons: CompletedSignalReason[];
  score: number;
  cover_image: string;
  background_image: string;
  headerUrl: string;
  coverUrls: string[];
  psnPlatform: string | null;
};

function trophySum(t?: TrophyBag | null) {
  if (!t) return 0;
  return (
    Number(t.bronze || 0) +
    Number(t.silver || 0) +
    Number(t.gold || 0) +
    Number(t.platinum || 0)
  );
}

function toUnix(iso: string | null | undefined) {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    lang?: string | null;
    excludeIds?: string[] | string | null;
    excludeNames?: string[] | string | null;
    limit?: number;
    scan?: number;
  }>(event);

  const tokens = readPsnTokensFromBody(body);
  if (!tokens.accessToken) throw psnError("accessToken gerekli", 401);

  const excludeIds = new Set(
    (Array.isArray(body?.excludeIds)
      ? body.excludeIds
      : String(body?.excludeIds || "")
          .split(",")
          .map((s) => s.trim())
    )
      .map((s) => String(s || "").trim())
      .filter(Boolean)
  );

  const excludeNames = new Set(
    (Array.isArray(body?.excludeNames)
      ? body.excludeNames
      : String(body?.excludeNames || "")
          .split("||")
          .map((s) => s.trim())
    )
      .map((s) => String(s || "").trim().toLowerCase())
      .filter(Boolean)
  );

  const limit = Math.min(24, Math.max(1, Number(body?.limit || 12) || 12));
  const scanCap = Math.min(80, Math.max(12, Number(body?.scan || 60) || 60));

  try {
    const { data, refreshed } = await fetchPsnTitles(tokens, {
      limit: 200,
      lang: body?.lang,
    });

    const pool = (data.titles || [])
      .map((t) => {
        const defined = trophySum(t.definedTrophies);
        const earned = trophySum(t.earnedTrophies);
        const countPct = defined
          ? Math.round((earned / defined) * 100)
          : 0;
        const sonyPct = Math.max(0, Math.min(100, Number(t.progress || 0)));
        // Kupa adedi + Sony progress — ikisinden yüksek olanı kullan
        const completionPct = Math.max(countPct, sonyPct);
        const platinum = Number(t.earnedTrophies?.platinum || 0);
        const hasPlatinum = platinum > 0;
        const isComplete = hasPlatinum || completionPct >= 100;
        return {
          npCommunicationId: String(t.npCommunicationId || ""),
          name: String(t.name || "").trim(),
          iconUrl: t.iconUrl || "",
          platform: t.platform ? String(t.platform) : null,
          completionPct,
          unlocked: earned,
          total: defined,
          isComplete,
          hasPlatinum,
          lastPlayed: toUnix(t.lastUpdatedDateTime),
          hidden: Boolean(t.hiddenFlag),
        };
      })
      .filter((t) => t.npCommunicationId && t.name && !t.hidden)
      .filter((t) => !excludeIds.has(t.npCommunicationId))
      .filter((t) => !excludeNames.has(t.name.toLowerCase()))
      .filter((t) => t.total > 0 && t.unlocked > 0)
      .sort(
        (a, b) =>
          b.completionPct - a.completionPct ||
          b.lastPlayed - a.lastPlayed
      )
      .slice(0, scanCap);

    const suggestions: PsnCompletedSuggestion[] = [];

    for (const game of pool) {
      const { score, reasons } = scoreCompletedCandidate({
        completionPct: game.completionPct,
        isComplete: game.isComplete,
        storyUnlocked: game.hasPlatinum,
        playtimeForeverMin: 0,
        lastPlayed: game.lastPlayed,
      });

      // Platin yoksa ve skor eşiğinin altındaysa atla
      if (!game.hasPlatinum && (score < 48 || !reasons.length)) continue;

      // Platin varsa “perfect” say — skor düşük kalsa bile öner
      let finalScore = score;
      let finalReasons = reasons;
      if (game.hasPlatinum && !reasons.includes("perfect")) {
        finalReasons = ["perfect", ...reasons];
        finalScore = Math.max(score, 100);
      }

      const cover = game.iconUrl || "";
      suggestions.push({
        platform: "psn",
        npCommunicationId: game.npCommunicationId,
        name: game.name,
        completionPct: game.completionPct,
        unlocked: game.unlocked,
        total: game.total,
        isComplete: game.isComplete,
        hasPlatinum: game.hasPlatinum,
        playtimeForeverMin: 0,
        lastPlayed: game.lastPlayed,
        storyAchievement: game.hasPlatinum ? "Platinum" : null,
        reasons: finalReasons,
        score: finalScore,
        cover_image: cover,
        background_image: cover,
        headerUrl: cover,
        coverUrls: cover ? [cover] : [],
        psnPlatform: game.platform,
      });
    }

    suggestions.sort(
      (a, b) => b.score - a.score || b.lastPlayed - a.lastPlayed
    );

    return {
      success: true,
      data: {
        scanned: pool.length,
        suggestions: suggestions.slice(0, limit),
      },
      refreshedToken: refreshed,
    };
  } catch (error: any) {
    if (error?.statusCode) throw error;
    throw psnError(
      error?.message || "PSN bitirme önerileri alınamadı",
      502,
      error
    );
  }
});
