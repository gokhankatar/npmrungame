/**
 * Radar'daki oyunun çıkış tarihi değişti mi? (saf; bağımlılık yok, birim testi var)
 * Tarih "YYYY-MM-DD"; yalnızca yılı biliniyorsa yılın son günü yazılır (radarSections.yearOnly ile aynı kural).
 */
export type IgdbRelease = { date?: number; date_format?: number; status?: number };
/** exact false: yalnızca yılı belli (date = YYYY-12-31) */
export type ReleaseInfo = { date: string; exact: boolean };

const DAY = /^\d{4}-\d{2}-\d{2}/;
const isoOf = (unix: number) => new Date(unix * 1000).toISOString().slice(0, 10);
/** IGDB durumları: 1 alfa, 2 beta, 4 kapandı, 5 iptal: çıkış sayılmaz. 3 erken erişim yalnızca başkası yoksa */
const NOT_RELEASE = new Set([1, 2, 4, 5]);

/** IGDB kayıtları → ilk çıkış günü; gün belli değilse yıl. date_format: 0 gün, 1 ay, 2 yıl, 3–6 çeyrek, 7 belirsiz */
export function igdbRelease(rows: IgdbRelease[] | undefined, first: number | undefined, nowMs: number): ReleaseInfo | null {
  const all = (rows || []).filter((r) => Number(r.date) && !NOT_RELEASE.has(Number(r.status)) && r.date_format !== 7);
  const full = all.filter((r) => r.status !== 3);
  const use = full.length ? full : all;
  const days = use.filter((r) => r.date_format === 0).map((r) => Number(r.date));
  if (days.length) return { date: isoOf(Math.min(...days)), exact: true };
  if (use.length) return { date: `${isoOf(Math.min(...use.map((r) => Number(r.date)))).slice(0, 4)}-12-31`, exact: false };
  // Ayrıntısız kayıt: geçmişteki tarih güvenilir, ilerideki çoğu zaman yer tutucu
  if (!rows?.length && first) {
    const day = isoOf(first);
    return first * 1000 < nowMs ? { date: day, exact: true } : { date: `${day.slice(0, 4)}-12-31`, exact: false };
  }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** Steam'in İngilizce tarihi: "Apr 29, 2027" ya da "29 Apr, 2027". "Q2 2027", "April 2027" gibi yaklaşık olanlar null */
export function steamRelease(text: string | null | undefined): ReleaseInfo | null {
  const s = String(text || "").trim();
  const m = s.match(/^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/) || s.match(/^(\d{1,2}) ([A-Za-z]{3}),? (\d{4})$/);
  if (!m) return null;
  const [mon, day] = /^\d/.test(m[1]!) ? [m[2]!, m[1]!] : [m[1]!, m[2]!];
  const i = MONTHS.indexOf(mon.toLowerCase());
  return i < 0 ? null : { date: `${m[3]}-${String(i + 1).padStart(2, "0")}-${day.padStart(2, "0")}`, exact: true };
}

/**
 * Listedeki tarih + kaynağın tarihi → yazılacak tarih ve haber.
 * news: "announced" tarih ilk kez belli oldu, "moved" tarih değişti; yalnızca ilerideki kesin günler haberdir.
 */
export function releaseChange(stored: string | null | undefined, found: ReleaseInfo | null, today: string): { date: string; news: "announced" | "moved" | null } | null {
  if (!found) return null;
  const old = DAY.test(String(stored || "")) ? String(stored).slice(0, 10) : null;
  if (old === found.date) return null;
  const oldExact = old !== null && !old.endsWith("-12-31");
  if (!found.exact) {
    // Kesin gün, daha ileri bir yıla ertelenmedikçe yıla çevrilmez
    if (oldExact && (old < today || found.date.slice(0, 4) <= old.slice(0, 4))) return null;
    return { date: found.date, news: null };
  }
  // Listede kesin gün varsa geçmiş bir tarih onu ezmez (başka platformun ya da eski sürümün çıkışı olabilir)
  if (oldExact && found.date < today) return null;
  if (found.date < today) return { date: found.date, news: null };
  return { date: found.date, news: oldExact ? "moved" : "announced" };
}
