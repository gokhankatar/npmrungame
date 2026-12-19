export type CompletedSignalReason =
  | "perfect"
  | "high_completion"
  | "story_achievement"
  | "main_time";

export function scoreCompletedCandidate(opts: {
  completionPct: number;
  isComplete: boolean;
  /** Bitiş başarımı alınmış */
  storyUnlocked: boolean;
  /** Bitiş başarımı bilinmiyor ama ana hikâye süresi dolmuş */
  timeDone?: boolean;
  playtimeForeverMin: number;
  lastPlayed: number;
}): { score: number; reasons: CompletedSignalReason[] } {
  const reasons: CompletedSignalReason[] = [];
  let score = 0;

  if (opts.isComplete || opts.completionPct >= 100) {
    reasons.push("perfect");
    score += 100;
  } else if (opts.storyUnlocked) {
    reasons.push("story_achievement");
    score += 70 + Math.round(opts.completionPct / 5);
  } else if (opts.timeDone) {
    reasons.push(opts.completionPct >= 80 ? "high_completion" : "main_time");
    score += 48 + Math.round(opts.completionPct / 5);
  }

  if (!reasons.length) return { score: 0, reasons };

  // Son oynanan / süre ile hafif boost
  if (opts.lastPlayed > 0) {
    const days =
      (Date.now() / 1000 - opts.lastPlayed) / (60 * 60 * 24);
    if (days < 30) score += 8;
    else if (days < 180) score += 4;
  }
  if (opts.playtimeForeverMin >= 600) score += 4;

  return { score, reasons };
}
