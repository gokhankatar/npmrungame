/** Konsol (PSN / Xbox) canlı durumu: sunucu 5 dakikada bir kendisi bakar ve yazar (discoverAchievementCron) */
export type LivePresencePlatform = "psn" | "xbox";

export type LivePresence = {
  platform: LivePresencePlatform;
  game: string;
  iconUrl: string | null;
  atMs: number;
};

/** Bu süreden eski kayıt "canlı" sayılmaz. İki tur sığar: tek başarısız tur oyuncuyu listeden düşürmez */
export const LIVE_PRESENCE_MAX_AGE_MS = 11 * 60_000;
/** Aynı oyuna bu süre içinde dönen oyuncunun "kaç saattir oyunda" sayacı sıfırlanmaz */
export const LIVE_GAP_MS = 15 * 60_000;

/** Platformun cevabı. null: oyunda değil · undefined: sorulamadı */
export type LiveCheck = Omit<LivePresence, "atMs"> | null | undefined;

/** Profile yazılacak kayıt. null: silinir · undefined: dokunulmaz (en az bir platform cevap vermedi ve oyun bulunamadı) */
export function nextPresence(prev: unknown, checks: LiveCheck[], now: number): LivePresence | null | undefined {
  const found = checks.find((c) => !!c);
  if (found) return { ...found, atMs: now };
  return prev && checks.length && checks.every((c) => c === null) ? null : undefined;
}

/** seenMs: oyunda son görüldüğü an (eski kayıtta yok) */
export type LiveSince = { game: string; atMs: number; seenMs?: number };

/** Kim ne zamandır oynuyor: oyundan yeni düşenler LIVE_GAP_MS kadar saklanır */
export function nextSince(prev: Record<string, LiveSince>, current: Map<string, string>, now: number): Record<string, LiveSince> {
  const out: Record<string, LiveSince> = {};
  for (const [uid, p] of Object.entries(prev)) {
    if (!current.has(uid) && p.seenMs && now - p.seenMs <= LIVE_GAP_MS) out[uid] = p;
  }
  for (const [uid, game] of current) {
    out[uid] = { game, atMs: prev[uid]?.game === game ? prev[uid]!.atMs : now, seenMs: now };
  }
  return out;
}

export function parseLivePresence(
  raw: unknown,
  now = Date.now()
): LivePresence | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const platform = r.platform === "xbox" ? "xbox" : r.platform === "psn" ? "psn" : null;
  const game = String(r.game || "").trim();
  const atMs = Number(r.atMs || 0);
  if (!platform || !game || !Number.isFinite(atMs)) return null;
  if (now - atMs > LIVE_PRESENCE_MAX_AGE_MS || atMs - now > 60_000) return null;
  const iconUrl = String(r.iconUrl || "").trim() || null;
  return { platform, game, iconUrl, atMs };
}
