import { SITE_URL, STATIC_ROUTE_SEO, DEFAULT_OG_IMAGE } from "~/utils/siteSeo";
import { MAIN_NAV_SCHEMA } from "~/utils/siteSchema";

function buildSitemapXml() {
  const fromStatic = STATIC_ROUTE_SEO.filter((r) => !r.noIndex).map(
    (r) => r.path
  );
  const fromNav = MAIN_NAV_SCHEMA.map((r) => r.path);
  const paths = [...new Set([...fromStatic, ...fromNav, "/kesfet"])];

  const lastmod = new Date().toISOString().slice(0, 10);

  const priorityFor = (path: string) => {
    if (path === "/") return "1.0";
    if (path === "/top-9" || path === "/hakkimizda" || path === "/kesfet")
      return "0.9";
    if (path.startsWith("/auth/")) return "0.8";
    return "0.75";
  };

  const changefreqFor = (path: string) => {
    if (path === "/" || path === "/kesfet") return "daily";
    if (path === "/top-9" || path === "/hakkimizda") return "weekly";
    return "monthly";
  };

  const urls = paths
    .map((path) => {
      const loc = path === "/" ? SITE_URL : `${SITE_URL}${path}`;
      const imageBlock =
        path === "/"
          ? `
    <image:image>
      <image:loc>${DEFAULT_OG_IMAGE}</image:loc>
      <image:title>npmrungame</image:title>
      <image:caption>Kişisel oyun paneli ve en yeni AAA oyunlar</image:caption>
    </image:image>`
          : "";
      return `
  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreqFor(path)}</changefreq>
    <priority>${priorityFor(path)}</priority>${imageBlock}
  </url>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls}
</urlset>`;
}

/**
 * GET + HEAD zorunlu: Google Search Console önce HEAD atıyor;
 * sadece `.get.ts` varken HEAD 404 → "Getirilemedi".
 */
export default defineEventHandler((event) => {
  const method = event.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    setResponseStatus(event, 405);
    setHeader(event, "Allow", "GET, HEAD");
    return "Method Not Allowed";
  }

  const xml = buildSitemapXml();
  setHeader(event, "Content-Type", "application/xml; charset=utf-8");
  setHeader(event, "Cache-Control", "public, max-age=3600");
  setHeader(event, "Content-Length", String(Buffer.byteLength(xml, "utf8")));

  if (method === "HEAD") {
    setResponseStatus(event, 200);
    return "";
  }

  return xml;
});
