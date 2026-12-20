import { cacheGet, cacheSet } from "../../utils/infra/cache";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { requireSteamId, steamGet } from "../../utils/integrations/steam/steamApi";

/**
 * POST /api/steam/achievement-summaries
 * body: { steamId, games: [[appId, playtimeForeverMin], ...] } (en fazla 120)
 *
 * Panel ana sayfası toplam Steam başarımı için oynanan her oyuna ayrı
 * /api/steam/player-achievements?summary=1 atıyordu (~40 istek, her açılışta).
 * Bu uç tek istekte döner; oyun başı sonuç Redis'te saklanır. Anahtar oynama
 * süresini içerir: oyun oynanmadıysa başarım da değişmemiştir.
 */

type AchRes = {
  playerstats?: {
    success?: boolean;
    achievements?: Array<{ achieved: number }>;
  };
};

export type AchSummary = {
  unlocked: number;
  total: number;
  completionPct: number;
  isComplete: boolean;
} | null;

const MAX_GAMES = 120;
const CONCURRENCY = 6;
const TTL_SEC = 12 * 60 * 60;

export default defineEventHandler(async (event) => {
  // Tek istek 120 Steam çağrısına dönüşebilir → kotayı korumak için kaba sınır
  const ip = getRequestIP(event, { xForwardedFor: true }) || "unknown";
  rateLimit(`achsum:${ip}`, 30, 10 * 60 * 1000);
  const body = await readBody<{ steamId?: string; games?: unknown }>(event);
  const steamId = requireSteamId(body?.steamId);
  const games = (Array.isArray(body?.games) ? body!.games : [])
    .map((g) => (Array.isArray(g) ? g : []))
    .map(([a, p]) => [Number(a), Math.max(0, Math.floor(Number(p) || 0))] as const)
    .filter(([a]) => Number.isInteger(a) && a > 0)
    .slice(0, MAX_GAMES);

  const out: Record<string, AchSummary> = {};
  let failed = 0;
  let i = 0;

  async function worker() {
    while (i < games.length) {
      const [appId, playtime] = games[i++]!;
      const key = `steam:achsum:v1:${steamId}:${appId}:${playtime}`;
      const hit = await cacheGet<{ v: AchSummary }>(key).catch(() => null);
      if (hit) {
        out[appId] = hit.v;
        continue;
      }
      let soft = false;
      try {
        const res = await steamGet<AchRes>(
          "/ISteamUserStats/GetPlayerAchievements/v0001/",
          { steamid: steamId, appid: appId }
        ).catch((e: any) => {
          // 400: oyunda başarım yok → "yok" (önbelleğe alınır)
          // 403: profil gizli ya da API anahtarı sorunu → "yok" ama saklanmaz
          const s = Number(e?.statusCode || e?.response?.status || 0);
          if (s === 400) return null;
          if (s === 403) {
            soft = true;
            return null;
          }
          throw e;
        });
        const stats = res?.playerstats;
        let v: AchSummary = null;
        if (stats && stats.success !== false) {
          const raw = stats.achievements || [];
          const total = raw.length;
          const unlocked = raw.filter((a) => a.achieved === 1).length;
          if (total > 0) {
            v = {
              unlocked,
              total,
              completionPct: Math.round((unlocked / total) * 100),
              isComplete: unlocked === total,
            };
          }
        }
        out[appId] = v;
        // 403 önbelleğe alınmaz (API anahtarı sorunu da 403 döner)
        if (!soft) await cacheSet(key, { v }, TTL_SEC).catch(() => {});
      } catch {
        failed += 1; // sonuç yok → istemci bu oyunu sonra yeniden sorar
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, games.length) }, () => worker())
  );
  return { success: true, data: out, failed };
});
