/**
 * Radar listesini üç bölüme ayırır (saf; bağımlılık yok, birim testi var):
 * - upcoming: çıkışı bugün ya da ileride, en yakın üstte
 * - released: çıkmış, en yeni çıkan üstte
 * - tba: çıkış tarihi belli değil
 * Tarih "YYYY-MM-DD" (ya da ISO) olarak verilir; gün yerel saate göre karşılaştırılır.
 */
export type RadarSectionKey = "upcoming" | "released" | "tba";

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "2027-02-04" → yerel gün başlangıcı (ms); geçersizse null */
export function releaseDay(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const t = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
  return Number.isFinite(t) ? t : null;
}

export function radarSection(iso: string | null | undefined, now = new Date()): RadarSectionKey {
  const day = releaseDay(iso);
  if (day == null) return "tba";
  return day >= dayStart(now) ? "upcoming" : "released";
}

/** Sıralı tek liste: önce yaklaşanlar, sonra çıkanlar, en sonda tarihsizler */
export function sortRadar<T>(list: T[], isoOf: (item: T) => string | null | undefined, now = new Date()): T[] {
  const order: Record<RadarSectionKey, number> = { upcoming: 0, released: 1, tba: 2 };
  return list
    .map((item, i) => ({ item, i, iso: isoOf(item), sec: radarSection(isoOf(item), now) }))
    .sort((a, b) => {
      if (a.sec !== b.sec) return order[a.sec] - order[b.sec];
      if (a.sec === "tba") return a.i - b.i;
      const da = releaseDay(a.iso)!, db = releaseDay(b.iso)!;
      return a.sec === "upcoming" ? da - db : db - da;
    })
    .map((x) => x.item);
}

/** Sayfadaki öğeleri bölümlere ayırır (boş bölüm dönmez), sıra korunur */
export function groupRadar<T>(list: T[], isoOf: (item: T) => string | null | undefined, now = new Date()) {
  const out: { key: RadarSectionKey; items: T[] }[] = [];
  for (const item of list) {
    const key = radarSection(isoOf(item), now);
    const last = out[out.length - 1];
    if (last && last.key === key) last.items.push(item);
    else out.push({ key, items: [item] });
  }
  return out;
}
