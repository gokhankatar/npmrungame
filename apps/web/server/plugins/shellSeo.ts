import { ogImageFor, pickLang, withLang } from "../../app/utils/site/ogImages";

/**
 * /top-10 ve /oyuncu sunucuda çizilmiyor: gövdesi boş giden sayfa anasayfanın başlığını, adresini ve görselini
 * taşıyordu. Paylaşılan linkin önizlemesi sayfanın kendisini göstersin.
 */
const TITLES = {
  "/top-10": { tr: "Top 9 oyun listesi | npmrungame", en: "Top 9 games list | npmrungame" },
  "/oyuncu": { tr: "Oyuncu profili | npmrungame", en: "Player profile | npmrungame" },
};
const TEXTS = {
  "/top-10": { tr: "Topluluğun Top 9 oyun listesine bak, kendi 9'unu oluştur ve paylaş.", en: "See this Top 9 games list, then create and share your own." },
  "/oyuncu": { tr: "Oyunları, başarımları ve oynama süreleriyle npmrungame oyuncu profili.", en: "An npmrungame player profile: games, achievements and playtime." },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("render:html", (html, { event }) => {
    const path = getRequestURL(event).pathname.replace(/\/+$/, "");
    const root = (Object.keys(TITLES) as (keyof typeof TITLES)[]).find((p) => path === p || path.startsWith(`${p}/`));
    if (!root) return;
    const lang = pickLang(getCookie(event, "npmrungame-locale"), getQuery(event).lang);
    const og = ogImageFor(path, lang);
    const page = `https://www.npmrungame.com${path}`;
    const title = TITLES[root][lang];
    const text = TEXTS[root][lang];
    const meta = (attr: "name" | "property", key: string, value: string) => `<meta ${attr}="${key}" content="${esc(value)}">`;
    const head = html.head
      .join("\n")
      .replace(/<title>[^<]*<\/title>/g, "")
      .replace(/<link[^>]+rel="canonical"[^>]*>/g, "")
      .replace(/<meta (?:name|property)="(?:description|robots|googlebot|og:[^"]+|twitter:[^"]+)"[^>]*>/g, "");
    html.head = [
      `<title>${esc(title)}</title>`,
      meta("name", "description", text),
      // Profiller arama sonuçlarına girmez
      meta("name", "robots", root === "/oyuncu" || path === root ? "noindex, nofollow" : "index, follow, max-image-preview:large"),
      `<link rel="canonical" href="${esc(page)}">`,
      meta("property", "og:type", "website"),
      meta("property", "og:site_name", "npmrungame"),
      meta("property", "og:locale", lang === "en" ? "en_US" : "tr_TR"),
      meta("property", "og:title", title),
      meta("property", "og:description", text),
      meta("property", "og:url", withLang(page, lang)),
      meta("property", "og:image", og.url),
      meta("property", "og:image:type", "image/jpeg"),
      meta("property", "og:image:width", "1200"),
      meta("property", "og:image:height", "630"),
      meta("property", "og:image:alt", og.alt),
      meta("name", "twitter:card", "summary_large_image"),
      meta("name", "twitter:title", title),
      meta("name", "twitter:description", text),
      meta("name", "twitter:image", og.url),
      head,
    ];
  });
});
