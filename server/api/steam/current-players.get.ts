import { steamGet } from "../../utils/steamApi";

/**
 * Steam'de bir (veya birkaç) oyunu şu an oynayan kişi sayısı.
 * ISteamUserStats/GetNumberOfCurrentPlayers — oyun başına 5 dk Redis önbelleği.
 * Query: appIds=730,570 (en fazla 30)
 * Yanıt: { players: { "730": 1058687, "570": null } } — null: Steam vermedi
 */
const MAX_APPS = 30;

export default defineEventHandler(async (event) => {
  const raw = String(getQuery(event).appIds || getQuery(event).appId || "");
  const appIds = [
    ...new Set(
      raw
        .split(",")
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  ].slice(0, MAX_APPS);
  if (!appIds.length) {
    throw createError({ statusCode: 400, statusMessage: "Geçersiz appIds" });
  }

  setHeader(event, "Cache-Control", "private, max-age=120");

  const entries = await Promise.all(
    appIds.map(async (appId) => {
      const { data } = await cached<{ n: number | null }>(
        `steam:current-players:${appId}`,
        5 * 60,
        async () => {
          try {
            const res = await steamGet<{
              response?: { player_count?: number; result?: number };
            }>("/ISteamUserStats/GetNumberOfCurrentPlayers/v1/", {
              appid: appId,
            });
            const n = res?.response?.player_count;
            return {
              n: res?.response?.result === 1 && Number.isFinite(n) ? Number(n) : null,
            };
          } catch {
            return { n: null };
          }
        }
      );
      return [String(appId), data.n] as const;
    })
  );

  return { players: Object.fromEntries(entries) as Record<string, number | null> };
});
