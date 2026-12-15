/**
 * Keşfet "En İyi Oyuncular" sıralama puanı.
 *
 * Platin en değerli; başarımlar ve birden çok platformda oynamak çarpan alır.
 * Saat ve oyun sayısı tavanlıdır — sadece saat basarak zirveye çıkılamaz.
 * Formül /rehber/siralama-algoritmasi sayfasında da anlatılır; değer
 * değiştirirsen oradaki metni de güncelle (RANK_WEIGHTS tek kaynak).
 */

/**
 * Sıralama verisi sürümü.
 * 3: Epic + Nintendo saat/oyun (+ Epic başarım) platform çarpanına dahil.
 * 2: platin tüm zamanlar (Steam %100 oyun + PSN platin).
 */
export const RANK_VERSION = 3;

export const RANK_WEIGHTS = {
  /** Her platin / %100 başarım */
  platinum: 100,
  /** Altın kupa */
  gold: 8,
  /** Gümüş kupa */
  silver: 3,
  /** Bronz kupa + Steam / Epic başarımı */
  bronze: 1,
  /** Oynama saati başına puan */
  hour: 0.5,
  /** Saat puanı tavanı (≈ 1000 saat) */
  hoursCap: 500,
  /** Dokunulan oyun başına puan */
  game: 1.5,
  /** Oyun puanı tavanı (≈ 100 oyun) */
  gamesCap: 150,
  /**
   * Platin + başarım puanına uygulanan platform çarpanı.
   * index = bu yıl hareketi olan platform sayısı (0…5):
   * Steam / PSN / Xbox / Epic / Nintendo
   */
  platformMultiplier: [1, 1, 1.2, 1.4, 1.55, 1.7] as const,
  /** Eski (0–100) kart puanı için geçici tahmin katsayısı */
  legacyFactor: 10,
} as const;

export type RankStats = {
  platinum: number;
  gold: number;
  silver: number;
  bronze: number;
  hours: number;
  games: number;
  /** Bu yıl hareketi olan platform sayısı (Steam / PSN / Xbox / Epic / Nintendo) */
  platforms: number;
};

export type RankBreakdown = {
  platinumPts: number;
  achievementPts: number;
  platformMultiplier: number;
  hoursPts: number;
  gamesPts: number;
  total: number;
  achievementCount: number;
};

function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function platformMultiplierFor(platforms: number) {
  const max = RANK_WEIGHTS.platformMultiplier.length - 1;
  const idx = Math.max(0, Math.min(max, Math.round(num(platforms))));
  return RANK_WEIGHTS.platformMultiplier[idx];
}

export function computeRankBreakdown(stats: Partial<RankStats>): RankBreakdown {
  const W = RANK_WEIGHTS;
  const platinumPts = num(stats.platinum) * W.platinum;
  const achievementPts =
    num(stats.gold) * W.gold +
    num(stats.silver) * W.silver +
    num(stats.bronze) * W.bronze;
  const platformMultiplier = platformMultiplierFor(num(stats.platforms));
  const hoursPts = Math.min(W.hoursCap, num(stats.hours) * W.hour);
  const gamesPts = Math.min(W.gamesCap, num(stats.games) * W.game);
  const total = Math.round(
    (platinumPts + achievementPts) * platformMultiplier + hoursPts + gamesPts
  );
  return {
    platinumPts,
    achievementPts,
    platformMultiplier,
    hoursPts,
    gamesPts,
    total,
    achievementCount:
      num(stats.gold) + num(stats.silver) + num(stats.bronze),
  };
}

export function computeRankPoints(stats: Partial<RankStats>) {
  return computeRankBreakdown(stats).total;
}

export type EffectiveRank = {
  points: number | null;
  /** Yeni formülle hesaplanmadı; eski kart puanından tahmin */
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
    return {
      points: Math.round(pts),
      estimated: false,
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
