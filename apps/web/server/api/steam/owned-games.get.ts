import { cached, cacheDel, cacheKeys, wantsFresh } from "../../utils/infra/cache";
import {
  requireSteamId,
  steamCoverCandidates,
  steamGet,
  steamIconUrl,
} from "../../utils/integrations/steam/steamApi";

type OwnedGamesResponse = {
  response?: {
    game_count?: number;
    games?: Array<{
      appid: number;
      name?: string;
      playtime_forever?: number;
      playtime_2weeks?: number;
      img_icon_url?: string;
      rtime_last_played?: number;
    }>;
  };
};

const TTL_SEC = 300; // 5 dk

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const steamId = requireSteamId(query.steamId);
  const fresh = wantsFresh(query as Record<string, unknown>);

  try {
    const { data, cache } = await cached(
      cacheKeys.steamOwned(steamId),
      TTL_SEC,
      async () => {
        const raw = await steamGet<OwnedGamesResponse>(
          "/IPlayerService/GetOwnedGames/v0001/",
          {
            steamid: steamId,
            include_appinfo: true,
            include_played_free_games: true,
          }
        );

        const games = (raw.response?.games || []).map((g) => {
          const iconUrl = steamIconUrl(g.appid, g.img_icon_url);
          const coverUrls = steamCoverCandidates(g.appid, {
            iconHash: g.img_icon_url,
          });
          return {
            appId: g.appid,
            name: g.name || `App ${g.appid}`,
            playtimeForeverMin: g.playtime_forever || 0,
            playtime2WeeksMin: g.playtime_2weeks || 0,
            lastPlayed: g.rtime_last_played || 0,
            iconUrl,
            capsuleUrl: coverUrls[2] || coverUrls[0] || "",
            headerUrl: coverUrls[0] || "",
            coverUrls,
          };
        });

        games.sort((a, b) => b.playtimeForeverMin - a.playtimeForeverMin);

        const totalPlaytimeMin = games.reduce(
          (s, g) => s + g.playtimeForeverMin,
          0
        );

        return {
          success: true as const,
          data: {
            gameCount: raw.response?.game_count ?? games.length,
            totalPlaytimeMin,
            games,
          },
        };
      },
      { fresh }
    );

    // Boş kütüphaneyi uzun süre cache’leme (geçici privacy / API boş cevabı)
    if (!data?.data?.games?.length) {
      await cacheDel(cacheKeys.steamOwned(steamId));
    }

    setHeader(event, "X-Cache", cache);
    return data;
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 500,
      statusMessage: error?.statusMessage || "Steam owned games hatası",
      data: {
        message:
          error?.data?.message ||
          "Kütüphane alınamadı. Profil gizliliği / API key kontrol et.",
      },
    });
  }
});
