/**
 * Oyuncu Kimliği: üyenin bağlı tüm platformlarından (Steam, PlayStation, Xbox, Epic, Nintendo) paylaşılabilir kart.
 * Saf hesaplar (sunucu ve sayfa kullanır, tt yok: metinler sayfada çevrilir).
 *
 * Birikmiş oyun (backlog): parası ödenmiş, 2 saatten az oynanmış oyunlar. Süresi IGDB ortalamasından
 * (bilinenler) ve bilinenlerin ortancasından (bilinmeyenler). Bitirme yılı: ölçülen haftalık tempoyla.
 * Aynı oyun birden çok platformdaysa tek oyun sayılır: süreler toplanır, fiyat bir kez.
 */

export const BACKLOG_MAX_MIN = 120;
/** Bilinmeyen oyun süresi için ortanca yoksa */
const FALLBACK_GAME_HOURS = 15;
/** Bu tempodan düşükse "bu tempoyla bitmiyor" */
const MIN_WEEKLY_MIN = 30;

export type IdentityGame = {
  appId: number;
  name: string;
  minutes: number;
  /** TL kuruş; null: fiyatı yok / bilinmiyor */
  priceCents: number | null;
  isFree: boolean;
  turkish: boolean;
  /** IGDB ana hikâye ortalaması (saat) */
  mainHours?: number | null;
  /** Süresi 0 olsa da açılmış (PlayStation/Xbox listesinde, kupa/başarım var): "hiç açılmamış" sayılmaz */
  opened?: boolean;
};

export type ArchetypeKey = "collector" | "loyal" | "marathon" | "explorer" | "veteran" | "balanced";

export type IdentityStats = {
  games: number;
  played: number;
  unplayed: number;
  unplayedPct: number;
  totalMin: number;
  days: number;
  valueCents: number;
  unplayedValueCents: number;
  turkish: number;
  backlog: number;
  backlogHours: number;
  /** Haftalık tempo (dakika): ölçülen son dönem; boşsa hesabın ömür boyu ortalaması */
  weeklyMin: number;
  paceSource: "recent" | "lifetime";
  /** Birikmiş oyunları bitireceği yıl; null: bu tempoyla bitmez */
  finishYear: number | null;
  topShare: number;
  avgPlayedHours: number;
  archetype: ArchetypeKey;
  /** İkincil özellikler (rozetler) */
  traits: ArchetypeKey[];
};

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length / 2;
  return s.length % 2 ? s[Math.floor(m)]! : (s[m - 1]! + s[m]!) / 2;
};

/** Oyuncu tipleri: her biri 0-1 arası puan; en yüksek olan ana tip */
export function archetypeScores(s: { games: number; unplayedPct: number; topShare: number; avgPlayedHours: number; medianPlayedHours: number; played: number; accountYears: number }) {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const scores: Record<ArchetypeKey, number> = {
    collector: s.games >= 15 ? clamp((s.unplayedPct - 0.25) / 0.3) : 0,
    loyal: clamp((s.topShare - 0.3) / 0.3),
    marathon: clamp((s.avgPlayedHours - 15) / 45),
    explorer: s.played >= 20 ? clamp((8 - s.medianPlayedHours) / 6) * clamp(s.played / 40) : 0,
    veteran: clamp((s.accountYears - 8) / 8),
    balanced: 0.3,
  };
  return scores;
}

export function identityStats(games: IdentityGame[], opts: { recent2wMin: number; accountCreatedAt: number | null; now: number }): IdentityStats {
  const played = games.filter((g) => g.minutes > 0 || g.opened);
  const totalMin = games.reduce((a, g) => a + g.minutes, 0);
  const unplayedList = games.filter((g) => g.minutes === 0 && !g.opened);
  const paid = (g: IdentityGame) => !g.isFree && (g.priceCents ?? 0) > 0;
  const valueCents = games.reduce((a, g) => a + (paid(g) ? g.priceCents! : 0), 0);
  const unplayedValueCents = unplayedList.reduce((a, g) => a + (paid(g) ? g.priceCents! : 0), 0);

  const backlogList = games.filter((g) => paid(g) && g.minutes < BACKLOG_MAX_MIN);
  const known = backlogList.map((g) => g.mainHours).filter((h): h is number => !!h && h > 0);
  const fill = median(known) ?? FALLBACK_GAME_HOURS;
  const backlogHours = backlogList.reduce((a, g) => a + Math.max(0, (g.mainHours && g.mainHours > 0 ? g.mainHours : fill) - g.minutes / 60), 0);

  const recentWeekly = Math.round(opts.recent2wMin / 2);
  const ageWeeks = opts.accountCreatedAt ? (opts.now - opts.accountCreatedAt) / (7 * 86_400_000) : 0;
  const lifetimeWeekly = ageWeeks >= 4 ? Math.round(totalMin / ageWeeks) : 0;
  const paceSource: "recent" | "lifetime" = recentWeekly >= MIN_WEEKLY_MIN || !lifetimeWeekly ? "recent" : "lifetime";
  const weeklyMin = paceSource === "recent" ? recentWeekly : lifetimeWeekly;
  const now = new Date(opts.now);
  const finishYear =
    weeklyMin >= MIN_WEEKLY_MIN && backlogHours > 0
      ? new Date(opts.now + ((backlogHours * 60) / weeklyMin) * 7 * 86_400_000).getUTCFullYear()
      : backlogHours > 0
        ? null
        : now.getUTCFullYear();

  const top = played.reduce((m, g) => Math.max(m, g.minutes), 0);
  const timed = played.filter((g) => g.minutes > 0);
  const playedHours = timed.map((g) => g.minutes / 60);
  const avgPlayedHours = timed.length ? totalMin / 60 / timed.length : 0;
  const accountYears = opts.accountCreatedAt ? (opts.now - opts.accountCreatedAt) / (365.25 * 86_400_000) : 0;
  const unplayedPct = games.length ? unplayedList.length / games.length : 0;
  const topShare = totalMin ? top / totalMin : 0;

  const scores = archetypeScores({
    games: games.length,
    unplayedPct,
    topShare,
    avgPlayedHours,
    medianPlayedHours: median(playedHours) ?? 0,
    played: played.length,
    accountYears,
  });
  const ranked = (Object.entries(scores) as [ArchetypeKey, number][]).sort((a, b) => b[1] - a[1]);
  const archetype = ranked[0]![0];
  const traits = ranked.slice(1).filter(([k, v]) => k !== "balanced" && v >= 0.5).map(([k]) => k).slice(0, 2);

  return {
    games: games.length,
    played: played.length,
    unplayed: unplayedList.length,
    unplayedPct,
    totalMin,
    days: Math.round((totalMin / 1440) * 10) / 10,
    valueCents,
    unplayedValueCents,
    turkish: games.filter((g) => g.turkish).length,
    backlog: backlogList.length,
    backlogHours: Math.round(backlogHours),
    weeklyMin,
    paceSource,
    finishYear,
    topShare,
    avgPlayedHours: Math.round(avgPlayedHours * 10) / 10,
    archetype,
    traits,
  };
}

/** Saat histogramı kovası (yüzdelik için): 0,10,25,50,100,250,500,1000,2500,5000,10000+ */
export const HOUR_BUCKETS = [0, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
export const hourBucket = (hours: number) => {
  let b = 0;
  for (let i = 0; i < HOUR_BUCKETS.length; i++) if (hours >= HOUR_BUCKETS[i]!) b = i;
  return b;
};
/** Kendisinden az oynayanların oranı (kova içinde yarı sayılır) */
export function hourPercentile(hist: number[], hours: number): number | null {
  const total = hist.reduce((a, b) => a + b, 0);
  if (total < 30) return null;
  const b = hourBucket(hours);
  const below = hist.slice(0, b).reduce((a, x) => a + x, 0) + (hist[b] || 0) / 2;
  return Math.round((below / total) * 100);
}
