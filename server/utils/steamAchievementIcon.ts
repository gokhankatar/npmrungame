/**
 * Steam GetSchemaForGame icon URL’lerini normalize eder.
 * Yayıncı genelde 64–256px yükler; API ayrı “hi-res” boyutu vermez —
 * schema’daki dosya zaten eldeki en iyi çözünürlük.
 */
export function resolveSteamAchievementIcon(
  appId: string | number,
  rawIcon?: string | null
): string | null {
  const v = String(rawIcon || "").trim();
  if (!v) return null;

  const id = String(appId || "").trim();
  let url = v;
  if (!/^https?:\/\//i.test(url)) {
    if (!/^\d+$/.test(id)) return null;
    url = `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${id}/${v}`;
  }

  // Eski akamai host → güncel CDN (aynı dosya, daha tutarlı)
  url = url
    .replace(
      /^https?:\/\/steamcdn-a\.akamaihd\.net\//i,
      "https://cdn.cloudflare.steamstatic.com/"
    )
    .replace(
      /^https?:\/\/cdn\.akamai\.steamstatic\.com\//i,
      "https://cdn.cloudflare.steamstatic.com/"
    )
    .replace(
      /^https?:\/\/steamuserimages-a\.akamaihd\.net\//i,
      "https://cdn.cloudflare.steamstatic.com/"
    );

  return url;
}
