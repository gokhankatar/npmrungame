import { cached, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import { requireSteamId, steamGet } from "../../utils/integrations/steam/steamApi";

type SummaryResponse = {
  response?: {
    players?: Array<{
      steamid?: string;
      personaname?: string;
      avatarfull?: string;
      personastate?: number;
      gameextrainfo?: string;
      gameid?: string;
      profileurl?: string;
    }>;
  };
};

const TTL_SEC = 120; // 2 dk

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const steamId = requireSteamId(query.steamId);
  const fresh = wantsFresh(query as Record<string, unknown>);

  try {
    const { data, cache } = await cached(
      cacheKeys.steamSummary(steamId),
      TTL_SEC,
      async () => {
        const raw = await steamGet<SummaryResponse>(
          "/ISteamUser/GetPlayerSummaries/v0002/",
          { steamids: steamId }
        );
        return {
          success: true as const,
          data: raw.response?.players?.[0] || null,
        };
      },
      { fresh }
    );

    setHeader(event, "X-Cache", cache);
    return data;
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 500,
      statusMessage: error?.statusMessage || "Steam player summary hatası",
      data: {
        message: error?.data?.message || error?.message || "Profil alınamadı.",
      },
    });
  }
});
