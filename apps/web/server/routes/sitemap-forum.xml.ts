/** Forumun site haritası: konular, dolu kategoriler ve en az iki konusu olan oyunlar (public/robots.txt gösterir). Saatte bir yenilenir */
import { FORUM_KINDS, forumGamePath, forumKindPath, forumPath, type ForumKind } from "~/utils/forum/forum";
import { cacheGet, cacheSet } from "../utils/infra/cache";
import { apiFetch } from "../utils/integrations/api/apiClient";

const SITE_URL = "https://www.npmrungame.com";
const KEY = "forum:sitemap:v2";
type Row = { id: number; title: string; at: string; kind: ForumKind; gameId: number | null; gameName: string | null };

export default defineEventHandler(async (event) => {
  let xml = await cacheGet<string>(KEY);
  if (!xml) {
    const rows = await apiFetch<Row[]>("/internal/forum/sitemap");
    const latest = (list: Row[]) => list.reduce((m, r) => (r.at > m ? r.at : m), "");
    const url = (path: string, at: string) => `  <url><loc>${SITE_URL}${path}</loc>${at ? `<lastmod>${new Date(at).toISOString()}</lastmod>` : ""}</url>`;
    const games = Map.groupBy(rows.filter((r) => r.gameId && r.gameName), (r) => r.gameId!);
    const urls = [
      url("/forum", latest(rows)),
      ...FORUM_KINDS.map((k) => ({ k, list: rows.filter((r) => r.kind === k) })).filter((x) => x.list.length).map((x) => url(forumKindPath(x.k), latest(x.list))),
      ...[...games].filter(([, list]) => list.length > 1).map(([id, list]) => url(forumGamePath({ id, name: list[0]!.gameName! }), latest(list))),
      ...rows.map((r) => url(forumPath(r), r.at)),
    ];
    xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
    await cacheSet(KEY, xml, 3600);
  }
  setHeader(event, "Content-Type", "application/xml; charset=utf-8");
  return xml;
});
