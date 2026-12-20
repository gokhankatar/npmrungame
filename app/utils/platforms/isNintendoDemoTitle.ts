/** Demo / deneyim sürümü — kütüphanede gösterme */
export function isNintendoDemoTitle(title: string): boolean {
  const t = String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
  return (
    /\bdemo\b/.test(t) ||
    t.includes("demo version") ||
    t.includes("(demo)") ||
    t.includes("【demo】") ||
    t.includes("体験版") ||
    t.includes("デモ")
  );
}
