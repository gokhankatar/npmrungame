import {
  fetchSteamStoreHeader,
  requireSteamId,
  steamCoverCandidates,
  steamGet,
  steamIconUrl,
} from "../../utils/steamApi";

type RecentResponse = {
  response?: {
    total_count?: number;
    games?: Array<{
      appid: number;
      name?: string;
      playtime_2weeks?: number;
      playtime_forever?: number;
      img_icon_url?: string;
    }>;
  };
};

export default defineEventHandler(async (event) => {
  const steamId = requireSteamId(getQuery(event).steamId);

  try {
    const data = await steamGet<RecentResponse>(
      "/IPlayerService/GetRecentlyPlayedGames/v0001/",
      { steamid: steamId, count: 12 }
    );

    const raw = data.response?.games || [];

    // Yeni oyunlarda klasik CDN header.jpg yok — store’dan hash’li kapak (ilk 8)
    const headerById = new Map<number, string>();
    const needHeader = raw.slice(0, 8);
    for (let i = 0; i < needHeader.length; i += 4) {
      const batch = needHeader.slice(i, i + 4);
      const rows = await Promise.all(
        batch.map(async (g) => {
          const id = Number(g.appid || 0);
          if (!id) return null;
          const url = await fetchSteamStoreHeader(id);
          return url ? ([id, url] as const) : null;
        })
      );
      for (const row of rows) {
        if (row) headerById.set(row[0], row[1]);
      }
    }

    const games = raw.map((g) => {
      const appId = Number(g.appid || 0);
      const iconUrl = steamIconUrl(appId, g.img_icon_url);
      const storeHeader = headerById.get(appId) || null;
      const coverUrls = steamCoverCandidates(appId, {
        iconHash: g.img_icon_url,
        storeHeaderUrl: storeHeader,
      });
      return {
        appId,
        name: g.name || `App ${appId}`,
        playtime2WeeksMin: g.playtime_2weeks || 0,
        playtimeForeverMin: g.playtime_forever || 0,
        iconUrl,
        capsuleUrl: coverUrls[1] || coverUrls[0] || "",
        headerUrl: storeHeader || coverUrls[0] || "",
        coverUrls,
      };
    });

    return { success: true, data: { games } };
  } catch (error: any) {
    throw createError({
      statusCode: error?.statusCode || 500,
      statusMessage: "Steam recently played hatası",
      data: {
        message: error?.data?.message || "Son oynananlar alınamadı.",
      },
    });
  }
});