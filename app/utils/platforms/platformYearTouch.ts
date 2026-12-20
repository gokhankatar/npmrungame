/** Platform: bu yıl dokunulan oyunların lifetime saat tahmini */

export type PlatformYearSlice = {
  hoursApprox: number;
  gamesTouched: number;
};

export type PlatformYearLeaderId =
  | "steam"
  | "psn"
  | "xbox"
  | "epic"
  | "nintendo";

export type PlatformYearLeader = PlatformYearLeaderId | "tie" | "none";

export function calendarYearBounds(year = new Date().getFullYear()) {
  const startMs = new Date(year, 0, 1).getTime();
  const endMs = new Date(year + 1, 0, 1).getTime();
  return {
    year,
    startMs,
    endMs,
    startSec: Math.floor(startMs / 1000),
    endSec: Math.floor(endMs / 1000),
  };
}

/** ISO-8601 duration → saat (PT228H / P1DT12H…) */
export function parsePlayDurationHours(raw: string | null | undefined) {
  const s = String(raw || "").trim();
  if (!s) return 0;
  const m = s.match(
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i
  );
  if (!m) return 0;
  const days = Number(m[1] || 0);
  const h = Number(m[2] || 0);
  const min = Number(m[3] || 0);
  const sec = Number(m[4] || 0);
  return days * 24 + h + min / 60 + sec / 3600;
}

function parsePlayedMs(raw: string | null | undefined) {
  const s = String(raw || "").trim();
  if (!s) return NaN;
  const iso = s.length === 10 ? `${s}T12:00:00Z` : s;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : NaN;
}

export function steamYearTouch(
  games: Array<{
    playtimeForeverMin?: number;
    playtime2WeeksMin?: number;
    lastPlayed?: number;
  }>,
  year = new Date().getFullYear()
): PlatformYearSlice {
  const { startSec, endSec } = calendarYearBounds(year);
  const touched = games.filter((g) => {
    const lp = Number(g.lastPlayed || 0);
    // Asıl sinyal: bu yıl lastPlayed
    if (lp >= startSec && lp < endSec) return true;
    /**
     * Steam çoğu profilden `rtime_last_played=0` döner (gizlilik / API).
     * Kütüphane + başarım görünür ama yıl kartı 0 kalırdı.
     * playtime_2weeks > 0 → son 2 hafta oynanmış = bu yıl dokunulmuş say.
     */
    if (Number(g.playtime2WeeksMin || 0) > 0) return true;
    return false;
  });
  const hoursApprox = Math.round(
    touched.reduce((s, g) => s + Number(g.playtimeForeverMin || 0), 0) / 60
  );
  return { hoursApprox, gamesTouched: touched.length };
}

export function psnYearTouch(
  titles: Array<{
    playDuration?: string | null;
    lastPlayedDateTime?: string | null;
  }>,
  year = new Date().getFullYear()
): PlatformYearSlice {
  const { startMs, endMs } = calendarYearBounds(year);
  const touched = titles.filter((t) => {
    const iso = String(t.lastPlayedDateTime || "").trim();
    if (!iso) return false;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) && ms >= startMs && ms < endMs;
  });
  const hoursApprox = Math.round(
    touched.reduce((s, t) => s + parsePlayDurationHours(t.playDuration), 0)
  );
  return { hoursApprox, gamesTouched: touched.length };
}

export function xboxYearTouch(
  titles: Array<{
    minutesPlayed?: number | null;
    lastPlayed?: string | null;
  }>,
  year = new Date().getFullYear()
): PlatformYearSlice {
  const { startMs, endMs } = calendarYearBounds(year);
  const touched = titles.filter((t) => {
    const iso = String(t.lastPlayed || "").trim();
    if (!iso) return false;
    const ms = new Date(iso).getTime();
    return Number.isFinite(ms) && ms >= startMs && ms < endMs;
  });
  const hoursApprox = Math.round(
    touched.reduce((s, t) => s + Math.max(0, Number(t.minutesPlayed) || 0), 0) /
      60
  );
  return { hoursApprox, gamesTouched: touched.length };
}

type CompanionPlayRow = {
  playtimeSeconds?: number | null;
  lastPlayedDate?: string | null;
};

/** Epic / Nintendo companion satırları: lastPlayedDate gün hassasiyeti */
export function companionYearTouch(
  games: CompanionPlayRow[],
  year = new Date().getFullYear()
): PlatformYearSlice {
  const { startMs, endMs } = calendarYearBounds(year);
  const touched = games.filter((g) => {
    const ms = parsePlayedMs(g.lastPlayedDate);
    return Number.isFinite(ms) && ms >= startMs && ms < endMs;
  });
  const hoursApprox = Math.round(
    touched.reduce(
      (s, g) => s + Math.max(0, Number(g.playtimeSeconds) || 0) / 3600,
      0
    )
  );
  return { hoursApprox, gamesTouched: touched.length };
}

export const epicYearTouch = companionYearTouch;
export const nintendoYearTouch = companionYearTouch;

export type EpicYearAch = {
  unlocked: number;
  platinums: number;
  lifetimePlatinums: number;
};

/** Epic başarımları: bu yıl unlock → bronze; %100 + bu yıl unlock → platin */
export function epicYearAchievements(
  games: Array<{
    lastPlayedDate?: string | null;
    achievements?: {
      state?: string;
      total?: number | null;
      unlocked?: number | null;
      items?: Array<{
        unlocked?: boolean | null;
        unlockedAt?: string | null;
      }>;
    } | null;
  }>,
  year = new Date().getFullYear()
): EpicYearAch {
  const { startMs, endMs } = calendarYearBounds(year);
  let unlocked = 0;
  let platinums = 0;
  let lifetimePlatinums = 0;

  for (const g of games) {
    const a = g.achievements;
    if (!a || a.state !== "known") continue;
    const total = Number(a.total || 0);
    const unlockedN = Number(a.unlocked || 0);
    const items = Array.isArray(a.items) ? a.items : [];
    const complete = total > 0 && unlockedN >= total;

    if (complete) lifetimePlatinums += 1;

    let yearUnlocks = 0;
    let lastUnlockMs = 0;
    for (const it of items) {
      if (!it?.unlocked) continue;
      const t = it.unlockedAt ? Date.parse(String(it.unlockedAt)) : NaN;
      if (!Number.isFinite(t)) continue;
      if (t > lastUnlockMs) lastUnlockMs = t;
      if (t >= startMs && t < endMs) yearUnlocks += 1;
    }

    // unlockedAt yoksa: bu yıl oynandıysa tüm unlock’ları yıla yaz (yaklaşık)
    if (!yearUnlocks && unlockedN > 0) {
      const playedMs = parsePlayedMs(g.lastPlayedDate);
      if (Number.isFinite(playedMs) && playedMs >= startMs && playedMs < endMs) {
        yearUnlocks = unlockedN;
        lastUnlockMs = playedMs;
      }
    }

    unlocked += yearUnlocks;
    if (
      complete &&
      lastUnlockMs >= startMs &&
      lastUnlockMs < endMs
    ) {
      platinums += 1;
    }
  }

  return { unlocked, platinums, lifetimePlatinums };
}

export function pickPlatformYearLeader(
  slices: Partial<Record<PlatformYearLeaderId, PlatformYearSlice>>
): PlatformYearLeader {
  const entries = (
    Object.entries(slices) as Array<[PlatformYearLeaderId, PlatformYearSlice]>
  )
    .filter(([, s]) => s)
    .map(([id, s]) => ({
      id,
      hours: Number(s.hoursApprox || 0),
      games: Number(s.gamesTouched || 0),
    }));

  const withHours = entries.filter((e) => e.hours > 0);
  if (!withHours.length) {
    const withGames = entries.filter((e) => e.games > 0);
    if (!withGames.length) return "none";
    const maxG = Math.max(...withGames.map((e) => e.games));
    const tops = withGames.filter((e) => e.games === maxG);
    return tops.length === 1 ? tops[0]!.id : "tie";
  }

  const maxH = Math.max(...withHours.map((e) => e.hours));
  const tops = withHours.filter((e) => e.hours === maxH);
  return tops.length === 1 ? tops[0]!.id : "tie";
}

export function hoursPct(
  hours: number,
  total: number,
  fallbackEqualParts = 3
) {
  if (total <= 0) return Math.round(100 / Math.max(1, fallbackEqualParts));
  return Math.round((Math.max(0, hours) / total) * 100);
}
