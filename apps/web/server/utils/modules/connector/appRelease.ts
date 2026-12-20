/**
 * Masaüstü uygulamasının yayımlanmış son sürümü (GitHub "latest" release).
 * GitHub API sınırına takılmamak için sonuç 30 dk saklanır; ulaşılamazsa null.
 */
import { cached } from "../../infra/cache";

const API = "https://api.github.com/repos/gokhankatar/npmrungame/releases/latest";
type Release = { version: string | null; installer: string | null };

export async function latestAppRelease(): Promise<Release> {
  const { data } = await cached<Release>("desktop:latest-release:v1", 30 * 60, async () => {
    try {
      const rel = await $fetch<{ tag_name?: string; assets?: { name: string; browser_download_url: string }[] }>(API, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "npmrungame-server" },
        timeout: 5_000,
      });
      const tag = String(rel?.tag_name || "").replace(/^v/i, "");
      return {
        version: /^\d+\.\d+\.\d+/.test(tag) ? tag : null,
        installer: rel.assets?.find((a) => /-Setup\.exe$/.test(a.name))?.browser_download_url ?? null,
      };
    } catch {
      return { version: null, installer: null };
    }
  });
  return data;
}
