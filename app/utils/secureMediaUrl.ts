/**
 * HTTPS sayfada http:// avatar / CDN URL’leri mixed-content uyarısı verir.
 * (PSN çoğu avatarı hâlâ http://static-resource.np.community… olarak döndürüyor.)
 */
export function ensureHttpsUrl(
  url: string | null | undefined
): string | null {
  const u = String(url || "").trim();
  if (!u) return null;
  if (u.startsWith("http://")) return `https://${u.slice("http://".length)}`;
  return u;
}
