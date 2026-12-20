type Loc = "tr" | "en";

/**
 * Bildirim zamanı:
 *  - bugün/yakın: "az önce", "3 dk önce", "2 sa önce", "Dün", "4 gün önce"
 *  - 7 günden eski: "21 Haziran" (farklı yıl ise "21 Haziran 2025")
 */
export function formatNotifTime(
  ms: number,
  locale: Loc = "tr",
  now: number = Date.now()
): string {
  if (!ms || !Number.isFinite(ms)) return "";
  const en = locale === "en";
  const diff = Math.max(0, now - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return en ? "just now" : "az önce";
  if (min < 60) return en ? `${min} min ago` : `${min} dk önce`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return en ? `${hour}h ago` : `${hour} sa önce`;
  const day = Math.floor(hour / 24);
  if (day === 1) return en ? "Yesterday" : "Dün";
  if (day < 7) return en ? `${day} days ago` : `${day} gün önce`;

  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat(en ? "en-GB" : "tr-TR", {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(d);
}

/** Tooltip için tam tarih + saat */
export function formatNotifFull(ms: number, locale: Loc = "tr"): string {
  if (!ms || !Number.isFinite(ms)) return "";
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}
