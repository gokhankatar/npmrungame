/**
 * Sıralama (v4) için TÜM ZAMANLAR istatistikleri — platform ham verisinden saf toplama.
 * Ağ çağrısı yok; PanelPeriodSummary veriyi çeker, burası sayar (test edilebilir).
 */
import { parsePlayDurationHours } from "~/utils/platforms/platformYearTouch";
import type { RankStats } from "~/utils/ranking/rankScore";

export type RankPlatformSlice = {
  hours: number;
  games: number;
  platinum: number;
  gold: number;
  silver: number;
  bronze: number;
};

export const emptyRankSlice = (): RankPlatformSlice => ({
  hours: 0,
  games: 0,
  platinum: 0,
  gold: 0,
  silver: 0,
  bronze: 0,
});

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? x : 0;
};

/**
 * Steam: kütüphane (saat + oyun) + başarım taraması (tüm zamanlar açılan + %100 oyun).
 * Başarım taraması en çok oynanan oyunlarla sınırlı olabilir → yaklaşık alt sınır.
 */
export function steamLifetime(
  owned: Array<{ playtimeForeverMin?: number }>,
  ach: { unlocked: number; platinums: number } | null
): RankPlatformSlice {
  const played = owned.filter((g) => n(g.playtimeForeverMin) > 0);
  return {
    ...emptyRankSlice(),
    hours: played.reduce((s, g) => s + n(g.playtimeForeverMin), 0) / 60,
    games: played.length,
    platinum: ach ? n(ach.platinums) : 0,
    bronze: ach ? n(ach.unlocked) : 0,
  };
}

/** PSN: trophyTitles.earnedTrophies (tüm zamanlar) + played.playDuration */
export function psnLifetime(
  trophyTitles: Array<{
    earnedTrophies?: {
      bronze?: number;
      silver?: number;
      gold?: number;
      platinum?: number;
    } | null;
  }>,
  played: Array<{ playDuration?: string | null }>
): RankPlatformSlice {
  const s = emptyRankSlice();
  for (const t of trophyTitles) {
    const e = t.earnedTrophies || {};
    s.platinum += n(e.platinum);
    s.gold += n(e.gold);
    s.silver += n(e.silver);
    s.bronze += n(e.bronze);
  }
  s.hours = played.reduce((acc, t) => acc + parsePlayDurationHours(t.playDuration), 0);
  // Kupası olmayan (PS4 öncesi / uygulama) ve süresi olmayan başlıklar ayrı listelerde
  s.games = Math.max(trophyTitles.length, played.filter((t) => t.playDuration).length);
  return s;
}

/** Xbox: titleHistory — başarım sayısı + %100 oyun; dakika bazı başlıklarda eksik */
export function xboxLifetime(
  titles: Array<{
    type?: string | null;
    minutesPlayed?: number | null;
    achievement?: { currentAchievements?: number; totalAchievements?: number } | null;
  }>
): RankPlatformSlice {
  const s = emptyRankSlice();
  for (const t of titles) {
    // Uygulamalar (Netflix vb.) oyun sayılmaz
    if (t.type && String(t.type).toLowerCase() === "app") continue;
    const cur = n(t.achievement?.currentAchievements);
    const total = n(t.achievement?.totalAchievements);
    const minutes = n(t.minutesPlayed);
    if (cur > 0 || minutes > 0) s.games += 1;
    s.bronze += cur;
    if (total > 0 && cur >= total) s.platinum += 1;
    s.hours += minutes / 60;
  }
  return s;
}

/** Epic / Nintendo (Connector): playtimeSeconds + Epic başarımları */
export function companionLifetime(
  games: Array<{
    playtimeSeconds?: number | null;
    achievements?: { state?: string; total?: number | null; unlocked?: number | null } | null;
  }>
): RankPlatformSlice {
  const s = emptyRankSlice();
  for (const g of games) {
    const secs = n(g.playtimeSeconds);
    const a = g.achievements;
    const known = a && a.state === "known";
    const unlocked = known ? n(a!.unlocked) : 0;
    const total = known ? n(a!.total) : 0;
    if (secs > 0 || unlocked > 0) s.games += 1;
    s.hours += secs / 3600;
    s.bronze += unlocked;
    if (total > 0 && unlocked >= total) s.platinum += 1;
  }
  return s;
}

/** Platform dilimlerini sıralama istatistiğine çevir (platforms = oyun oynanmış platform) */
export function combineRankSlices(slices: RankPlatformSlice[]): RankStats {
  const out: RankStats = {
    platinum: 0,
    gold: 0,
    silver: 0,
    bronze: 0,
    hours: 0,
    games: 0,
    platforms: 0,
  };
  for (const s of slices) {
    out.platinum += s.platinum;
    out.gold += s.gold;
    out.silver += s.silver;
    out.bronze += s.bronze;
    out.hours += s.hours;
    out.games += s.games;
    if (s.games > 0 || s.hours >= 1) out.platforms += 1;
  }
  out.hours = Math.round(out.hours);
  return out;
}
