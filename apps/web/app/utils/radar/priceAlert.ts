/**
 * Radar fiyat alarmı: oyun başına fiyat geçmişi ve "haber verilsin mi" kararı (saf; sunucu ve sayfa).
 *
 * Haber: indirim en az MIN_CUT ve (şimdiye kadar gördüğümüz en düşük fiyat ya da BIG_CUT ve üstü indirim).
 * Aynı fiyat için tekrar haber verilmez; yalnızca daha da düşerse ya da RENOTIFY_DAYS sonra yeni bir indirimde.
 * "Tarihi dip" demek için fiyatı en az LOW_TRUST_DAYS gündür izliyor olmalıyız.
 */

export const MIN_CUT = 20;
export const BIG_CUT = 50;
export const RENOTIFY_DAYS = 30;
export const LOW_TRUST_DAYS = 30;
const DAY = 86_400_000;
const KEEP_POINTS = 120;

export type PriceWatch = {
  v: 1;
  appId: number;
  currency: string | null;
  /** İlk gözlem (ms) */
  since: number;
  /** En düşük indirimli fiyat (kuruş / cent) ve zamanı */
  low: number | null;
  lowAt: number | null;
  /** Son gözlem */
  last: number | null;
  regular: number | null;
  cut: number;
  at: number;
  /** Son haber */
  notifiedPrice: number | null;
  notifiedAt: number | null;
  /** Fiyat değiştiğinde nokta: [ms, fiyat] */
  points: [number, number][];
};

export type PriceObs = {
  final: number | null;
  initial: number | null;
  cut: number;
  currency: string | null;
  isFree: boolean;
  /** Mağazanın bilinen tarihi en düşüğü (IsThereAnyDeal): varsa izleme süresi beklenmez */
  knownLow?: number | null;
};

export function readWatch(raw: any, appId: number): PriceWatch | null {
  if (!raw || raw.v !== 1) return null;
  const n = (x: unknown) => (x == null || !Number.isFinite(Number(x)) ? null : Number(x));
  return {
    v: 1,
    appId,
    currency: raw.currency ? String(raw.currency) : null,
    since: Number(raw.since) || 0,
    low: n(raw.low),
    lowAt: n(raw.lowAt),
    last: n(raw.last),
    regular: n(raw.regular),
    cut: Number(raw.cut) || 0,
    at: Number(raw.at) || 0,
    notifiedPrice: n(raw.notifiedPrice),
    notifiedAt: n(raw.notifiedAt),
    points: Array.isArray(raw.points) ? raw.points.filter((p: any) => Array.isArray(p) && p.length === 2).map((p: any) => [Number(p[0]), Number(p[1])]) : [],
  };
}

/** Yeni gözlemi işler; alert: haber verilecekse türü */
export function observePrice(prev: PriceWatch | null, appId: number, o: PriceObs, now: number): { watch: PriceWatch; alert: null | { kind: "low" | "cut"; price: number; regular: number | null; cut: number; currency: string | null } } {
  const w: PriceWatch = prev
    ? { ...prev, points: [...prev.points] }
    : { v: 1, appId, currency: o.currency, since: now, low: null, lowAt: null, last: null, regular: null, cut: 0, at: now, notifiedPrice: null, notifiedAt: null, points: [] };
  if (o.isFree || o.final == null || o.final <= 0) {
    w.at = now;
    return { watch: w, alert: null };
  }
  // Para birimi değiştiyse (ör. TL → USD) geçmiş karşılaştırılamaz: baştan
  if (w.currency && o.currency && w.currency !== o.currency) {
    Object.assign(w, { currency: o.currency, since: now, low: null, lowAt: null, notifiedPrice: null, notifiedAt: null, points: [] });
  }
  w.currency = o.currency || w.currency;
  const wasLow = w.low;
  if (w.last !== o.final) {
    w.points.push([now, o.final]);
    if (w.points.length > KEEP_POINTS) w.points = w.points.slice(-KEEP_POINTS);
  }
  w.last = o.final;
  w.regular = o.initial ?? w.regular;
  w.cut = o.cut;
  w.at = now;
  if (w.low == null || o.final < w.low) {
    w.low = o.final;
    w.lowAt = now;
  }

  let alert: ReturnType<typeof observePrice>["alert"] = null;
  if (o.cut >= MIN_CUT) {
    const trusted = now - w.since >= LOW_TRUST_DAYS * DAY;
    const known = o.knownLow != null && o.knownLow > 0 && o.final <= o.knownLow;
    const isLow = known || (trusted && (wasLow == null || o.final <= wasLow));
    const fresh = w.notifiedPrice == null || o.final < w.notifiedPrice || (w.notifiedAt != null && now - w.notifiedAt > RENOTIFY_DAYS * DAY);
    if (fresh && (isLow || o.cut >= BIG_CUT)) {
      alert = { kind: isLow ? "low" : "cut", price: o.final, regular: w.regular, cut: o.cut, currency: w.currency };
      w.notifiedPrice = o.final;
      w.notifiedAt = now;
    }
  } else if (w.notifiedPrice != null && w.notifiedAt != null && now - w.notifiedAt > 7 * DAY) {
    // İndirim bitti: bir sonraki indirimde aynı fiyata yeniden haber verilebilsin
    w.notifiedPrice = null;
  }
  return { watch: w, alert };
}

/** Fiyat metni: TRY → "449 TL", USD → "$12.99" */
export function priceText(cents: number, currency: string | null, en = false): string {
  const v = cents / 100;
  const c = String(currency || "TRY").toUpperCase();
  if (c === "TRY") return `${v.toLocaleString(en ? "en" : "tr", { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })} TL`;
  try {
    return v.toLocaleString(en ? "en-US" : "tr-TR", { style: "currency", currency: c });
  } catch {
    return `${v.toFixed(2)} ${c}`;
  }
}
