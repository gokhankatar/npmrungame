/** "27 Eki 2026" (bilinmiyorsa "—") */
export function formatDay(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return new Date(ms).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "az önce / 12 dk önce / 3 saat önce / 2 gün önce"; 30 günden eskiyse tarih */
export function formatSeen(ms: number | null | undefined): string {
  if (!ms) return "—";
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 2) return "az önce";
  if (min < 60) return `${min} dk önce`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} saat önce`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} gün önce` : formatDay(ms);
}

/** Son 15 dakikada görüldü mü (yeşil nokta) */
export function isRecentlySeen(ms: number | null | undefined): boolean {
  return !!ms && Date.now() - ms < 15 * 60_000;
}
