import {
  cached,
  cacheKeys,
  psnCacheSubject,
  wantsFresh,
} from "../../utils/infra/cache";
import { listFinale, psnEarned } from "../../utils/modules/achievements/finaleAchievement";
import {
  fetchPsnTitles,
  fetchPsnTitleTrophies,
  mapPsnUpstreamFailure,
  psnError,
  readPsnTokensFromBody,
} from "../../utils/integrations/psn/psnApi";
import {
  scoreCompletedCandidate,
  type CompletedSignalReason,
} from "../../utils/integrations/steam/steamCompletedSignals";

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
  /** Son kupanın zamanı (unix sn) */
  finishedAt: number;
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

/** Platini alınmamış oyunlardan bitiş kupasına bakılacak en fazla oyun ve yapay zekâya sorulacak yeni oyun */
const FINALE_MAX = 12;
const ASK_MAX = 4;
const TTL_SEC = 900; // 15 dk — pahalı tarama

export default defineEventHandler(async (event) => {
  const body = await readBody<{
    accessToken?: string;
    refreshToken?: string | null;
    expiresAt?: number | null;
    onlineId?: string | null;
    accountId?: string | null;
    lang?: string | null;
    excludeIds?: string[] | string | null;
    excludeNames?: string[] | string | null;
    limit?: number;
    scan?: number;
    fresh?: boolean | string | number;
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
  const lang = String(body?.lang || "tr");
  const subject = psnCacheSubject({
    onlineId: body?.onlineId,
    accountId: body?.accountId,
    refreshToken: tokens.refreshToken,
    accessToken: tokens.accessToken,
  });
  const fresh = wantsFresh(body as Record<string, unknown>);

  try {
    let refreshedToken: unknown = null;
    const { data: scored, cache } = await cached(
      cacheKeys.psnCompletedSuggest(subject, lang),
      TTL_SEC,
      async () => {
        const { data, refreshed } = await fetchPsnTitles(tokens, {
          limit: 200,
          lang: body?.lang,
        });
        refreshedToken = refreshed;

        const pool = (data.titles || [])
          .map((t) => {
            const defined = trophySum(t.definedTrophies);
            const earned = trophySum(t.earnedTrophies);
            const countPct = defined
              ? Math.round((earned / defined) * 100)
              : 0;
            const sonyPct = Math.max(
              0,
              Math.min(100, Number(t.progress || 0))
            );
            const completionPct = Math.max(countPct, sonyPct);
            const platinum = Number(t.earnedTrophies?.platinum || 0);
            const hasPlatinum = platinum > 0;
            const isComplete = hasPlatinum || completionPct >= 100;
            return {
              npCommunicationId: String(t.npCommunicationId || ""),
              name: String(t.name || "").trim(),
              iconUrl: t.iconUrl || "",
              service: t.npServiceName || null,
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
          .filter((t) => t.total > 0 && t.unlocked > 0)
          .sort(
            (a, b) =>
              b.completionPct - a.completionPct ||
              b.lastPlayed - a.lastPlayed
          )
          .slice(0, scanCap);

        const suggestions: PsnCompletedSuggestion[] = [];

        // Platini olmayan oyunda karar bitiş kupasında (en çok ilerlenenden başlanır)
        const open = pool.filter((g) => !g.isComplete && g.completionPct >= 20).slice(0, FINALE_MAX);
        const finales = new Map<string, Awaited<ReturnType<typeof listFinale>>>();
        let asked = 0;
        let next = 0;
        await Promise.all(
          Array.from({ length: 4 }, async () => {
            while (next < open.length) {
              const g = open[next++]!;
              const tro = await fetchPsnTitleTrophies(refreshedToken ? { ...tokens, ...(refreshedToken as object) } : tokens, g.npCommunicationId, g.service).catch(() => null);
              if (!tro) continue;
              const rows = psnEarned(tro.data?.trophies || []);
              let state = await listFinale(`psn:${g.npCommunicationId}`, g.name, rows, { ask: false });
              if (!state && asked < ASK_MAX) {
                asked++;
                state = await listFinale(`psn:${g.npCommunicationId}`, g.name, rows, { timeout: 12_000 });
              }
              finales.set(g.npCommunicationId, state);
            }
          })
        );

        for (const game of pool) {
          const finale = finales.get(game.npCommunicationId);
          const { score, reasons } = scoreCompletedCandidate({
            completionPct: game.completionPct,
            isComplete: game.isComplete,
            storyUnlocked: game.hasPlatinum || !!finale?.done,
            // PlayStation bu listede süre vermiyor: bitiş kupası bilinmiyorsa kupaların çoğu alınmış olmalı
            timeDone: !finale?.known && game.completionPct >= 80,
            playtimeForeverMin: 0,
            lastPlayed: game.lastPlayed,
          });

          if (!game.hasPlatinum && !reasons.length) continue;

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
            finishedAt: !game.isComplete && finale?.at ? Math.round(finale.at / 1000) : game.lastPlayed,
            storyAchievement: game.hasPlatinum ? "Platinum" : finale?.name || null,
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
          scanned: pool.length,
          suggestions,
        };
      },
      { fresh }
    );

    const suggestions = (scored.suggestions || [])
      .filter((s) => !excludeIds.has(s.npCommunicationId))
      .filter((s) => !excludeNames.has(s.name.toLowerCase()))
      .slice(0, limit);

    setHeader(event, "X-Cache", cache);
    return {
      success: true,
      data: {
        scanned: scored.scanned,
        suggestions,
      },
      refreshedToken: cache === "hit" ? null : refreshedToken,
    };
  } catch (error: any) {
    throw mapPsnUpstreamFailure(error, "PSN bitirme önerileri alınamadı");
  }
});
