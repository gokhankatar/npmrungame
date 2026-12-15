/** PlayStation / yıl kartı skor — 250+ saatte taban ≥80; 100 için platin bonusu */

export type YearTrophyCounts = {
  bronze: number;
  silver: number;
  gold: number;
  platinum: number;
};

export type PsnYearScoreInput = {
  yearHours: number;
  gamesTouched: number;
  trophies: YearTrophyCounts;
};

export type PsnYearScoreResult = {
  score: number;
  grade: "S" | "A" | "B" | "C" | "D";
  hoursPts: number;
  trophyPts: number;
  gamesPts: number;
  platinumPts: number;
  trophyTotal: number;
  platinumRatePct: number;
};

export function trophyTotal(t: YearTrophyCounts) {
  return (
    Number(t.bronze || 0) +
    Number(t.silver || 0) +
    Number(t.gold || 0) +
    Number(t.platinum || 0)
  );
}

export function trophyWeightedNonPlat(t: YearTrophyCounts) {
  return (
    Number(t.bronze || 0) * 0.2 +
    Number(t.silver || 0) * 0.6 +
    Number(t.gold || 0) * 2.2
  );
}

export function emptyYearTrophies(): YearTrophyCounts {
  return { bronze: 0, silver: 0, gold: 0, platinum: 0 };
}

export function gradeFromScore(score: number): PsnYearScoreResult["grade"] {
  if (score >= 90) return "S";
  if (score >= 80) return "A";
  if (score >= 65) return "B";
  if (score >= 45) return "C";
  return "D";
}

/** Keşfet / profil — sadece S–D; bozuk "0" vb. yok say */
export function normalizePlayerCardGrade(
  grade: unknown,
  score?: number | null
): PsnYearScoreResult["grade"] | null {
  const g = String(grade || "")
    .trim()
    .toUpperCase();
  if (/^[SABCD]$/.test(g)) return g as PsnYearScoreResult["grade"];
  if (score != null && Number.isFinite(score) && score > 0) {
    return gradeFromScore(Number(score));
  }
  return null;
}

/**
 * - 250+ saat → saat puanı 80 (altına düşmez)
 * - 250 altı orantılı (örn. 125 sa ≈ 40)
 * - Kalan 20: oyun (5) + kupa (5) + platin (10) → 100 için platin işe yarar
 */
export function scorePsnYear(input: PsnYearScoreInput): PsnYearScoreResult {
  const hours = Math.max(0, Number(input.yearHours) || 0);
  const games = Math.max(0, Number(input.gamesTouched) || 0);
  const trophies = input.trophies || emptyYearTrophies();
  const plats = Number(trophies.platinum || 0);

  const hoursPts =
    hours >= 250 ? 80 : Math.min(79, Math.round((hours / 250) * 80));

  const gamesPts = Math.min(5, Math.round(games / 8));
  const trophyPts = Math.min(
    5,
    Math.round(trophyWeightedNonPlat(trophies) / 50)
  );
  const platinumPts = Math.min(10, plats * 2);

  const platinumRatePct =
    games > 0 ? Math.round((plats / games) * 100) : 0;

  const score = Math.min(
    100,
    Math.max(0, hoursPts + gamesPts + trophyPts + platinumPts)
  );

  return {
    score,
    grade: gradeFromScore(score),
    hoursPts,
    trophyPts,
    gamesPts,
    platinumPts,
    trophyTotal: trophyTotal(trophies),
    platinumRatePct,
  };
}

export function scoreCombinedYear(opts: {
  steamHours: number;
  steamGames: number;
  psnHours: number;
  psnGames: number;
  xboxHours?: number;
  xboxGames?: number;
  epicHours?: number;
  epicGames?: number;
  nintendoHours?: number;
  nintendoGames?: number;
  trophies: YearTrophyCounts;
}): PsnYearScoreResult {
  const hours =
    Math.max(0, opts.steamHours) +
    Math.max(0, opts.psnHours) +
    Math.max(0, opts.xboxHours || 0) +
    Math.max(0, opts.epicHours || 0) +
    Math.max(0, opts.nintendoHours || 0);
  const games =
    Math.max(0, opts.steamGames) +
    Math.max(0, opts.psnGames) +
    Math.max(0, opts.xboxGames || 0) +
    Math.max(0, opts.epicGames || 0) +
    Math.max(0, opts.nintendoGames || 0);
  return scorePsnYear({
    yearHours: hours,
    gamesTouched: games,
    trophies: opts.trophies,
  });
}
