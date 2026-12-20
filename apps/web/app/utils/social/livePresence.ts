/** Konsol (PSN / Xbox) canlı durumu — istemci Firestore'a yazar, Keşfet okur */
export type LivePresencePlatform = "psn" | "xbox";

export type LivePresence = {
  platform: LivePresencePlatform;
  game: string;
  iconUrl: string | null;
  atMs: number;
};

/** İstemci bu aralıkta yeniler */
/** PSN/Xbox rate limit — poll ≥ Redis presence TTL ile uyumlu */
export const LIVE_PRESENCE_POLL_MS = 180_000;
/** Bu süreden eski kayıt "canlı" sayılmaz (sekme kapandıysa kendiliğinden düşer) */
export const LIVE_PRESENCE_MAX_AGE_MS = 270_000;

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
