/**
 * GET /api/games/duration?title=<ad>&year=<yıl>&platform=<aile> — oyun bitirme süresi (saniye).
 * docs/Hltb.md madde 5. Varsayılan feature-flag KAPALI (GAME_DURATION_API=1 ile açılır).
 * İstemci doğrudan HLTB'ye gitmez; yalnızca bu uç, açık sağlayıcılardan çözer.
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { providerStatus, resolveDuration, secondsToHours } from "../../utils/modules/duration";

export default defineEventHandler(async (event) => {
  // Feature flag: izin/altyapı hazır olana dek kapalı (geliştirmede mock için açık)
  if (!import.meta.dev && process.env.GAME_DURATION_API !== "1") {
    throw createError({ statusCode: 404, statusMessage: "not_enabled" });
  }

  const uid = await requireUser(event);
  rateLimit(`gameduration:${uid}`, 60, 60_000);

  const query = getQuery(event);
  const title = String(query.title || "").trim().slice(0, 160);
  const year = Math.floor(Number(query.year) || 0) || null;
  const platform = String(query.platform || "").trim().slice(0, 40) || null;
  if (!title) throw createError({ statusCode: 400, statusMessage: "title_required" });

  const d = await resolveDuration({ title, releaseYear: year, platform });
  if (!d) return { found: false, providers: providerStatus() };

  return {
    found: true,
    duration: {
      provider: d.provider,
      mainSeconds: d.mainSeconds,
      mainExtraSeconds: d.mainExtraSeconds,
      completionistSeconds: d.completionistSeconds,
      // gösterim kolaylığı için saat karşılıkları
      mainHours: secondsToHours(d.mainSeconds),
      mainExtraHours: secondsToHours(d.mainExtraSeconds),
      completionistHours: secondsToHours(d.completionistSeconds),
      matchConfidence: d.matchConfidence,
      sourceUrl: d.sourceUrl,
      fetchedAt: d.fetchedAt,
    },
    providers: providerStatus(),
  };
});
