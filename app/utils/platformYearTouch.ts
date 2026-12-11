/** Steam / PSN: bu yıl dokunulan oyunların lifetime saat tahmini */

export type PlatformYearSlice = {
  hoursApprox: number;
  gamesTouched: number;
};

export type PlatformYearLeader =
  | "steam"
  | "psn"
  | "xbox"
  | "tie"
  | "none";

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

export function pickPlatformYearLeader(
  steam: PlatformYearSlice,
  psn: PlatformYearSlice,
  xbox: PlatformYearSlice = { hoursApprox: 0, gamesTouched: 0 }
): PlatformYearLeader {
  const entries: Array<{
    id: Exclude<PlatformYearLeader, "tie" | "none">;
    hours: number;
    games: number;
  }> = [
    { id: "steam", hours: steam.hoursApprox, games: steam.gamesTouched },
    { id: "psn", hours: psn.hoursApprox, games: psn.gamesTouched },
    { id: "xbox", hours: xbox.hoursApprox, games: xbox.gamesTouched },
  ];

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
