/**
 * Oynama planı: seçilen oyunları oyuncunun temposuna göre takvime dizer.
 *
 * Kalan süre = hedefin ortalama süresi (ana hikâye / + yan içerik / %100) × oyuncunun bitirme hızı − oynadığı süre.
 * Bitirme hızı: oyuncunun bitirdiği oyunlarda oynadığı sürenin ortalama ana hikâye süresine oranı (ortanca).
 *
 * Takvim: oyunlar sırayla, tek seferde bir oyun oynanır. Her gün, tempo profilindeki o güne düşen dakika
 * kadar ilerlenir (bugün: bugün oynanan düşülür). Çıkmamış oyun çıkış gününden önce başlamaz; oyunlar
 * arasında istenen kadar mola günü bırakılır. Aynı hesap iyimser ve kötümser haftayla da yapılır: aralık.
 *
 * Saf dosya: sunucu ve sayfa kullanır, tt yok.
 */
import type { TtbTimes } from "./completion";
import { tempoDay, tempoDayStart, tempoWeekday, type TempoProfile } from "./playTempo";

export type PlanGoal = "main" | "extra" | "full";
const DAY = 86_400_000;
/** 3 yıldan uzun süren planlar "çok uzun" sayılır */
export const PLAN_HORIZON_DAYS = 3 * 365;
export const SPEED_MIN = 0.6;
export const SPEED_MAX = 1.8;
const SPEED_MIN_SAMPLES = 3;
/** Bu kadar oyundan sonra ölçülen hız olduğu gibi kullanılır; azken ortalamaya (×1) doğru çekilir */
const SPEED_FULL_SAMPLES = 8;

/** Hedefe göre ortalama süre (saat). Eksik hedefte bir alttaki kullanılır */
export function goalHours(ttb: TtbTimes | null | undefined, goal: PlanGoal): number | null {
  if (!ttb) return null;
  const order: (keyof TtbTimes)[] = goal === "full" ? ["full", "extra", "main"] : goal === "extra" ? ["extra", "main"] : ["main"];
  for (const k of order) {
    const v = Number(ttb[k]);
    if (v > 0) return v;
  }
  return null;
}

/**
 * Kalan saat. manualHours: oyuncunun kendi tahmini (ortalamanın yerine geçer, hız uygulanmaz).
 * Ortalamayı aşmış ama bitirmemiş oyuncu için en az %10 (en az 1 saat) kalır: "bitmek üzere".
 */
export function remainingHours(opts: {
  ttb: TtbTimes | null | undefined;
  goal: PlanGoal;
  playedMin: number | null | undefined;
  speed: number;
  manualHours?: number | null;
}): { total: number; left: number; nearlyDone: boolean } | null {
  const base = opts.manualHours && opts.manualHours > 0 ? opts.manualHours : goalHours(opts.ttb, opts.goal);
  if (!base) return null;
  const total = opts.manualHours && opts.manualHours > 0 ? base : base * opts.speed;
  const played = Math.max(0, Number(opts.playedMin) || 0) / 60;
  const floor = Math.min(total, Math.max(1, total * 0.1));
  const left = Math.max(floor, total - played);
  return { total, left, nearlyDone: total - played <= floor };
}

/** Bitirme hızı: oynanan / ortalama ana hikâye oranlarının ortancası (en az 3 oyun, az örnekte ×1'e yakın) */
export function finishSpeed(samples: { playedMin: number; mainHours: number }[]): { factor: number; samples: number } {
  const ratios = samples
    .filter((s) => s.playedMin > 0 && s.mainHours > 0)
    .map((s) => s.playedMin / 60 / s.mainHours)
    // Oyunu bitirip yıllarca oynamaya devam edenler ya da yarım kalmış süreler ölçüyü bozmasın
    .filter((r) => r >= 0.3 && r <= 3)
    .sort((a, b) => a - b);
  if (ratios.length < SPEED_MIN_SAMPLES) return { factor: 1, samples: ratios.length };
  const mid = ratios.length / 2;
  const median = ratios.length % 2 ? ratios[Math.floor(mid)]! : (ratios[mid - 1]! + ratios[mid]!) / 2;
  const trust = Math.min(1, ratios.length / SPEED_FULL_SAMPLES);
  const factor = 1 + (Math.min(SPEED_MAX, Math.max(SPEED_MIN, median)) - 1) * trust;
  return { factor: Math.round(factor * 100) / 100, samples: ratios.length };
}

export type PlanInput = {
  key: string;
  /** Kalan saat; null: süresi bilinmiyor (takvime girmez) */
  leftHours: number | null;
  /** Çıkış tarihi (YYYY-AA-GG ya da ISO); gelecekteyse o günden önce başlamaz */
  releaseDate?: string | null;
};

export type PlanSlot = {
  key: string;
  /** null: süresi yok ya da ufkun dışında */
  start: string | null;
  end: string | null;
  /** İyimser (erken) ve kötümser (geç) bitiş */
  endEarly: string | null;
  endLate: string | null;
  /** Oynanacak gün sayısı (başlangıç–bitiş arası, takvim günü) */
  days: number | null;
  /** Oyun henüz çıkmadı: başlangıç çıkış gününe bağlı */
  waitsRelease: boolean;
};

function releaseStart(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const t = Date.parse(String(raw).length === 10 ? `${raw}T12:00:00Z` : String(raw));
  return Number.isFinite(t) ? tempoDayStart(t) : null;
}

/** Tek senaryo: her oyunun başlangıç ve bitiş günü (gün başı ms) */
function simulate(games: PlanInput[], weekday: number[], scale: number, breakDays: number, todayMin: number, now: number) {
  const out = new Map<string, { start: number; end: number } | null>();
  const today = tempoDayStart(now);
  const limit = today + PLAN_HORIZON_DAYS * DAY;
  const perWeek = weekday.reduce((a, b) => a + b, 0) * scale;
  let day = today;
  // Gün içinde kalan dakika (bir oyun bitince aynı gün sıradakine geçilmez: gerçekçi)
  const capOf = (d: number) => {
    const c = (weekday[tempoWeekday(d + 3600_000)] || 0) * scale;
    return d === today ? Math.max(0, c - todayMin) : c;
  };
  for (const g of games) {
    if (g.leftHours == null || perWeek <= 0) {
      out.set(g.key, null);
      continue;
    }
    const rel = releaseStart(g.releaseDate);
    if (rel != null && rel > day) day = rel;
    let need = g.leftHours * 60;
    let start: number | null = null;
    while (day < limit) {
      const cap = capOf(day);
      if (cap > 0) {
        start ??= day;
        need -= cap;
        if (need <= 0) break;
      }
      day += DAY;
    }
    if (need > 0 || start == null) {
      out.set(g.key, null);
      day = limit;
      continue;
    }
    out.set(g.key, { start, end: day });
    day += DAY * (1 + Math.max(0, breakDays));
  }
  return out;
}

const dayStr = (ms: number | undefined | null) => (ms == null ? null : tempoDay(ms + 3600_000));

export function planSchedule(
  games: PlanInput[],
  profile: Pick<TempoProfile, "weekday" | "weeklyMin" | "weeklyLow" | "weeklyHigh" | "todayMin">,
  opts: { breakDays: number; now: number }
): PlanSlot[] {
  const w = profile.weeklyMin;
  const base = simulate(games, profile.weekday, 1, opts.breakDays, profile.todayMin, opts.now);
  const early = w > 0 ? simulate(games, profile.weekday, profile.weeklyHigh / w, opts.breakDays, profile.todayMin, opts.now) : base;
  const late = w > 0 ? simulate(games, profile.weekday, profile.weeklyLow / w, opts.breakDays, profile.todayMin, opts.now) : base;
  const today = tempoDayStart(opts.now);
  return games.map((g) => {
    const b = base.get(g.key);
    const rel = releaseStart(g.releaseDate);
    return {
      key: g.key,
      start: dayStr(b?.start),
      end: dayStr(b?.end),
      endEarly: dayStr(early.get(g.key)?.end),
      endLate: dayStr(late.get(g.key)?.end),
      days: b ? Math.round((b.end - b.start) / DAY) + 1 : null,
      waitsRelease: rel != null && rel > today,
    };
  });
}
