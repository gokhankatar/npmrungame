/**
 * Keşfet "En İyi Oyuncular" sıralama puanı (v4 — tüm zamanlar).
 *
 * Öncelik sırası (ağırlık büyükten küçüğe):
 *   1. Platin  — tüm zamanlar, tüm platformlar (PSN platin + Steam/Xbox/Epic %100 oyun)
 *   2. Saat    — tüm platformlardaki toplam oynama süresi, azalan artış (√)
 *   3. Çeşitlilik — aktif platform sayısı + oyun sayısı (√) + başarımlar (√)
 *   4. Quiz    — oyun quizlerinden toplanan puan (√); yalnızca ekler, düşürmez
 *
 * Saat ve başarımda karekök: çok oynamak / çok başarım hep puan getirir ama
 * yavaşlayarak — platin her zaman en belirleyici kalem olarak kalır.
 * Formül /rehber/siralama-algoritmasi sayfasında da anlatılır; değer
 * değiştirirsen RANK_VERSION'ı artır (RANK_WEIGHTS tek kaynak).
 */

/**
 * Sıralama verisi sürümü.
 * 4: tüm zamanlar; saat √ (tavansız), çeşitlilik ayrı kalem; Xbox %100 platin sayılır.
 * 3: Epic + Nintendo saat/oyun (+ Epic başarım) platform çarpanına dahil (yıllık).
 * 2: platin tüm zamanlar (Steam %100 oyun + PSN platin).
 */
export const RANK_VERSION = 4;

export const RANK_WEIGHTS = {
  /** Her platin / %100 tamamlanan oyun */
  platinum: 100,
  /** Saat puanı = hourCoef × √saat (100 sa → 150, 1000 sa → 474) */
  hourCoef: 15,
  /** Oyun oynanan (aktif) her platform için */
  platform: 40,
  /** Oyun puanı = gamesCoef × √oyun (100 oyun → 80) */
  gamesCoef: 8,
  /** Başarım puanı = achCoef × √(ağırlıklı başarım) (1000 → 158) */
  achCoef: 5,
  /** Ağırlıklı başarım: altın / gümüş / bronz ve diğer platform başarımları */
  achGold: 4,
  achSilver: 2,
  achBronze: 1,
  /** Quiz puanı = quizCoef × √(toplam quiz puanı) (100 → 30, 1000 → 95) */
  quizCoef: 3,
  /** Eski (0–100) kart puanı için geçici tahmin katsayısı */
  legacyFactor: 10,
} as const;

/** Desteklenen platform sayısı (Steam / PSN / Xbox / Epic / Nintendo) */
export const RANK_PLATFORM_MAX = 5;

/** Tüm zamanlar ham sayılar (profilde playerRankStats olarak saklanır) */
export type RankStats = {
  /** PSN platin + Steam/Xbox/Epic'te %100 tamamlanan oyun */
  platinum: number;
  /** PSN altın kupa */
  gold: number;
  /** PSN gümüş kupa */
  silver: number;
  /** PSN bronz kupa + Steam / Xbox / Epic başarımı */
  bronze: number;
  /** Tüm platformlarda toplam oynama saati */
  hours: number;
  /** Oynanmış oyun sayısı (tüm platformlar) */
  games: number;
  /** Oyun oynanmış platform sayısı (0…5) */
  platforms: number;
  /** Oyun quizlerinden toplanan puan */
  quiz?: number;
};

export type RankBreakdown = {
  platinumPts: number;
  hoursPts: number;
  platformPts: number;
  gamesPts: number;
  achievementPts: number;
  /** platformPts + gamesPts + achievementPts */
  diversityPts: number;
  quizPts: number;
  total: number;
  /** Ham başarım sayısı (altın + gümüş + bronz) */
  achievementCount: number;
  /** Ağırlıklı başarım (karekök öncesi) */
  achievementWeighted: number;
};

function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function computeRankBreakdown(stats: Partial<RankStats>): RankBreakdown {
  const W = RANK_WEIGHTS;
  const platinumPts = num(stats.platinum) * W.platinum;
  const hoursPts = W.hourCoef * Math.sqrt(num(stats.hours));
  const platforms = Math.min(RANK_PLATFORM_MAX, Math.round(num(stats.platforms)));
  const platformPts = platforms * W.platform;
  const gamesPts = W.gamesCoef * Math.sqrt(num(stats.games));
  const achievementWeighted =
    num(stats.gold) * W.achGold +
    num(stats.silver) * W.achSilver +
    num(stats.bronze) * W.achBronze;
  const achievementPts = W.achCoef * Math.sqrt(achievementWeighted);
  const diversityPts = platformPts + gamesPts + achievementPts;
  const quizPts = W.quizCoef * Math.sqrt(num(stats.quiz));
  const total = Math.round(platinumPts + hoursPts + diversityPts + quizPts);
  return {
    platinumPts: Math.round(platinumPts),
    hoursPts: Math.round(hoursPts),
    platformPts: Math.round(platformPts),
    gamesPts: Math.round(gamesPts),
    achievementPts: Math.round(achievementPts),
    diversityPts: Math.round(diversityPts),
    quizPts: Math.round(quizPts),
    total,
    achievementCount: num(stats.gold) + num(stats.silver) + num(stats.bronze),
    achievementWeighted,
  };
}

export function computeRankPoints(stats: Partial<RankStats>) {
  return computeRankBreakdown(stats).total;
}

export type EffectiveRank = {
  points: number | null;
  /** Güncel formülle hesaplanmadı (eski sürüm veya eski kart puanından tahmin) */
  estimated: boolean;
  platinum: number | null;
  achievements: number | null;
  platforms: number | null;
};

/** registered_users belgesinden sıralama puanını oku (eski hesaplar için tahmin) */
export function effectiveRankFromDoc(data: Record<string, any>): EffectiveRank {
  const pts = Number(data?.playerRankPoints);
  if (Number.isFinite(pts) && pts > 0) {
    const s = (data?.playerRankStats || {}) as Record<string, unknown>;
    const ach = num(s.gold) + num(s.silver) + num(s.bronze);
    const version = Number(data?.playerRankVersion || 1);
    return {
      points: Math.round(pts),
      // Eski sürüm: oyuncu panelini açınca v4 ile yeniden hesaplanır
      estimated: version < RANK_VERSION,
      platinum: s.platinum != null ? num(s.platinum) : null,
      achievements: s.gold != null || s.bronze != null ? ach : null,
      platforms: s.platforms != null ? num(s.platforms) : null,
    };
  }
  const legacy = Number(data?.playerCardScore);
  if (Number.isFinite(legacy) && legacy > 0) {
    return {
      points: Math.round(legacy * RANK_WEIGHTS.legacyFactor),
      estimated: true,
      platinum: null,
      achievements: null,
      platforms: null,
    };
  }
  return {
    points: null,
    estimated: false,
    platinum: null,
    achievements: null,
    platforms: null,
  };
}
