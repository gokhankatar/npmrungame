/** "27 Eki 2026" (bilinmiyorsa "—") */
export function formatDay(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return new Date(ms).toLocaleDateString(dateLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** "az önce / 12 dk önce / 3 saat önce / 2 gün önce"; 30 günden eskiyse tarih */
export function formatSeen(ms: number | null | undefined): string {
  if (!ms) return "—";
  const min = Math.round((Date.now() - ms) / 60_000);
  if (min < 2) return tt("az önce");
  if (min < 60) return tt(`{0} dk önce`, [min]);
  const h = Math.round(min / 60);
  if (h < 24) return tt(`{0} saat önce`, [h]);
  const d = Math.round(h / 24);
  return d < 30 ? tt(`{0} gün önce`, [d]) : formatDay(ms);
}

/** Son 15 dakikada görüldü mü (yeşil nokta) */
export function isRecentlySeen(ms: number | null | undefined): boolean {
  return !!ms && Date.now() - ms < 15 * 60_000;
}
