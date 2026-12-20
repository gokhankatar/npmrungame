/**
 * Steam'de şu an en çok oynanan oyun (ISteamChartsService, anahtarsız).
 * Ad ve görsel mağaza API'sinden. 10 dk Redis önbelleği.
 * Steam'e ulaşılamazsa { game: null } döner; sayfa kendi listesine düşer.
 */
type TopLive = {
  appId: number;
  name: string;
  current: number;
  peakToday: number;
  header: string;
  hero: string;
};

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "public, max-age=300");
  const { data } = await cached<{ game: TopLive | null }>(
    "steam:top-live",
    10 * 60,
    async () => {
      try {
        const chart = await $fetch<{
          response?: {
            ranks?: Array<{
              appid?: number;
              concurrent_in_game?: number;
              peak_in_game?: number;
            }>;
          };
        }>(
          "https://api.steampowered.com/ISteamChartsService/GetGamesByConcurrentPlayers/v1/",
          { timeout: 6_000 }
        );
        const first = chart?.response?.ranks?.[0];
        const appId = Number(first?.appid);
        if (!appId) return { game: null };

        let name = "";
        try {
          const store = await $fetch<
            Record<string, { success?: boolean; data?: { name?: string } }>
          >("https://store.steampowered.com/api/appdetails", {
            query: { appids: appId, filters: "basic", l: "turkish" },
            timeout: 6_000,
          });
          name = String(store?.[String(appId)]?.data?.name || "");
        } catch {
          /* ad olmadan da gösterilebilir */
        }
        if (!name) return { game: null };

        const cdn = `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}`;
        return {
          game: {
            appId,
            name,
            current: Number(first?.concurrent_in_game) || 0,
            peakToday: Number(first?.peak_in_game) || 0,
            header: `${cdn}/header.jpg`,
            hero: `${cdn}/library_hero.jpg`,
          },
        };
      } catch {
        return { game: null };
      }
    }
  );
  return data;
});
