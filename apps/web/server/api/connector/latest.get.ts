/**
 * Connector'ın yayımlanmış en son sürümü (GitHub "latest" release).
 * Panel, bilgisayardaki Connector sürümünü bununla karşılaştırıp
 * "Güncelle" butonunu gösterir. GitHub API sınırına takılmamak için
 * sonuç 30 dk Redis'te tutulur; GitHub'a ulaşılamazsa version null döner.
 */
const RELEASE_API =
  "https://api.github.com/repos/gokhankatar/npmrungame/releases/latest";

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "public, max-age=300");
  const { data } = await cached<{ version: string | null }>(
    "connector:latest-version",
    30 * 60,
    async () => {
      try {
        const rel = await $fetch<{ tag_name?: string; draft?: boolean }>(
          RELEASE_API,
          {
            headers: {
              Accept: "application/vnd.github+json",
              "User-Agent": "npmrungame-server",
            },
            timeout: 5_000,
          }
        );
        const tag = String(rel?.tag_name || "").replace(/^v/i, "");
        return { version: /^\d+\.\d+\.\d+/.test(tag) ? tag : null };
      } catch {
        return { version: null };
      }
    }
  );
  return data;
});
