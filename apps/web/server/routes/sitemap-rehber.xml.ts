/** Oyun rehberlerinin site haritası: yayındaki her rehber (public/robots.txt gösterir). Rehber yayınlanınca ya da kaldırılınca kendiliğinden güncellenir */
import { guideList } from "../utils/modules/guides/guideApi";

const SITE_URL = "https://www.npmrungame.com";

export default defineEventHandler(async (event) => {
  const guides = await guideList();
  // Güncelleme anı yayından eski olabiliyor (taslakken düzenlenen rehber): hangisi yeniyse o
  const at = (g: (typeof guides)[number]) => Math.max(g.updatedAtMs || 0, g.publishedAtMs || 0);
  const url = (path: string, ms: number) => `  <url><loc>${SITE_URL}${path}</loc>${ms ? `<lastmod>${new Date(ms).toISOString()}</lastmod>` : ""}</url>`;
  const urls = [url("/oyun-rehberi", Math.max(0, ...guides.map(at))), ...guides.map((g) => url(`/oyun-rehberi/${encodeURIComponent(g.slug)}`, at(g)))];
  setHeader(event, "Content-Type", "application/xml; charset=utf-8");
  setHeader(event, "Cache-Control", "public, max-age=300, s-maxage=3600");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
});
