/** Hikâye / bitirme başarımı ipuçları (apiName + displayName) */
const STORY_RE =
  /\b(story|main.?story|campaign|ending|true.?ending|bad.?ending|good.?ending|alternate.?ending|beat|beaten|finish|finished|complete|completed|completion|credits|epilogue|finale|clear|cleared|platinum|plati+n|100.?percent|game.?complete|complete.?the.?game|finish.?the.?game|beat.?the.?game|victory|conquer|bitir|tamamla|hikaye|son)\b/i;

export function looksLikeStoryAchievement(parts: Array<string | null | undefined>) {
  const blob = parts.filter(Boolean).join(" ");
  if (!blob.trim()) return false;
  return STORY_RE.test(blob);
}

export type CompletedSignalReason =
  | "perfect"
  | "high_completion"
  | "story_achievement";

export function scoreCompletedCandidate(opts: {
  completionPct: number;
  isComplete: boolean;
  storyUnlocked: boolean;
  playtimeForeverMin: number;
  lastPlayed: number;
}): { score: number; reasons: CompletedSignalReason[] } {
  const reasons: CompletedSignalReason[] = [];
  let score = 0;

  if (opts.isComplete || opts.completionPct >= 100) {
    reasons.push("perfect");
    score += 100;
  } else if (opts.completionPct >= 80) {
    reasons.push("high_completion");
    score += 70 + Math.min(20, opts.completionPct - 80);
  } else if (opts.completionPct >= 55 && opts.storyUnlocked) {
    reasons.push("story_achievement");
    score += 55 + Math.round(opts.completionPct / 5);
  } else if (opts.storyUnlocked && opts.playtimeForeverMin >= 120) {
    reasons.push("story_achievement");
    score += 48;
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
