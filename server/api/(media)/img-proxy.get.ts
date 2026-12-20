/**
 * Uzak kapak görsellerini same-origin proxy’ler.
 * html-to-image / canvas için CORS engelini aşar (RAWG / PSN vb.).
 */
const ALLOWED_HOSTS = new Set([
  "media.rawg.io",
  "images.igdb.com",
  "img.igdb.com",
  "avatars.steamstatic.com",
  "avatar.steamstatic.com",
  "cdn.cloudflare.steamstatic.com",
  "shared.cloudflare.steamstatic.com",
  "steamcdn-a.akamaihd.net",
  "steamuserimages-a.akamaihd.net",
  "cdn.akamai.steamstatic.com",
]);

function hostAllowed(hostname: string) {
  const h = String(hostname || "").toLowerCase();
  if (!h) return false;
  if (ALLOWED_HOSTS.has(h)) return true;
  return (
    h === "playstation.com" ||
    h.endsWith(".playstation.com") ||
    h === "playstation.net" ||
    h.endsWith(".playstation.net") ||
    h === "steamstatic.com" ||
    h.endsWith(".steamstatic.com") ||
    h === "steamcommunity.com" ||
    h.endsWith(".steamcommunity.com") ||
    h.endsWith(".akamaihd.net") ||
    h.endsWith(".ytimg.com") ||
    h === "i.ytimg.com" ||
    h.endsWith(".googleusercontent.com")
  );
}

export default defineEventHandler(async (event) => {
  const q = getQuery(event);
  const raw = String(q.url ?? "").trim();
  if (!raw) {
    throw createError({ statusCode: 400, statusMessage: "url required" });
  }

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    throw createError({ statusCode: 400, statusMessage: "invalid url" });
  }

  if (!["http:", "https:"].includes(target.protocol)) {
    throw createError({ statusCode: 400, statusMessage: "invalid protocol" });
  }
  if (!hostAllowed(target.hostname)) {
    throw createError({ statusCode: 403, statusMessage: "host not allowed" });
  }

  const upstream = await fetch(target.toString(), {
    headers: {
      Accept: "image/*,*/*",
      "User-Agent": "npmrungame-img-proxy/1.0",
    },
  });

  if (!upstream.ok) {
    throw createError({
      statusCode: upstream.status,
      statusMessage: "upstream image failed",
    });
  }

  const contentType = upstream.headers.get("content-type") || "image/jpeg";
  const buf = Buffer.from(await upstream.arrayBuffer());

  setHeader(event, "Content-Type", contentType);
  setHeader(event, "Cache-Control", "public, max-age=86400, immutable");
  setHeader(event, "Access-Control-Allow-Origin", "*");
  return buf;
});
