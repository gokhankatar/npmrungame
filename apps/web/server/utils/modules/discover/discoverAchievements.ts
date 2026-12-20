/**
 * Keşfet Akış — `recentAchievements` birleştirme (cron + Connector ortak).
 * Pencere dışı (FEED_ACH_MAX_AGE_MS) kayıtlar atılır, en yeni RECENT_ACH_STORE_MAX tutulur.
 */
import {
  FEED_ACH_MAX_AGE_MS,
  RECENT_ACH_STORE_MAX,
  type LastAchievement,
  type PsnTrophyType,
} from "../../../../app/utils/games/lastAchievement"; // göreli: companion testleri Nuxt dışında koşar

export type AchRow = LastAchievement & { ms: number };

const PLATFORMS = new Set(["steam", "psn", "xbox", "epic"]);

export function withinFeedWindow(ms: number, now = Date.now()) {
  return (
    Number.isFinite(ms) &&
    ms <= now + 60_000 &&
    now - ms <= FEED_ACH_MAX_AGE_MS
  );
}

export function achKey(
  a: Pick<LastAchievement, "platform" | "gameId" | "name" | "unlockedAt">
) {
  return `${a.platform}|${a.gameId}|${a.name}|${a.unlockedAt}`;
}

function num(v: unknown) {
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null;
}

/** Firestore'dan gelen ham kaydı doğrular; geçersiz / pencere dışıysa null */
export function toAchRow(raw: unknown, now = Date.now()): AchRow | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const platform = String(o.platform || "");
  if (!PLATFORMS.has(platform)) return null;
  const name = String(o.name || "").trim();
  const gameName = String(o.gameName || "").trim();
  const unlockedAt = String(o.unlockedAt || "").trim();
  if (!name || !gameName || !unlockedAt) return null;
  const ms = Date.parse(unlockedAt);
  if (!withinFeedWindow(ms, now)) return null;
  return {
    platform: platform as AchRow["platform"],
    name,
    description: o.description != null ? String(o.description) : null,
    icon: o.icon != null ? String(o.icon) : null,
    gameName,
    gameId: String(o.gameId || "").trim(),
    unlockedAt: new Date(ms).toISOString(),
    updatedAt: String(o.updatedAt || unlockedAt),
    trophyType: (o.trophyType as PsnTrophyType) || null,
    unlocked: num(o.unlocked),
    total: num(o.total),
    completionPct: num(o.completionPct),
    gameIcon: o.gameIcon != null ? String(o.gameIcon) : null,
    rarityPercent: num(o.rarityPercent),
    gamerscore: num(o.gamerscore),
    xp: num(o.xp),
    ms,
  };
}

export type MergeResult = {
  list: LastAchievement[];
  /** Daha önce kayıtlı olmayan (yeni) başarım sayısı */
  added: number;
  /** Yazmaya değer bir fark var mı (yeni kayıt veya süresi dolan kayıt) */
  changed: boolean;
};

export function mergeAchievements(
  existing: unknown,
  incoming: AchRow[],
  now = Date.now()
): MergeResult {
  const map = new Map<string, AchRow>();
  let existingCount = 0;
  if (Array.isArray(existing)) {
    existingCount = existing.length;
    for (const item of existing) {
      const row = toAchRow(item, now);
      if (row) map.set(achKey(row), row);
    }
  }
  const keptExisting = map.size;

  let added = 0;
  for (const row of incoming) {
    if (!withinFeedWindow(row.ms, now)) continue;
    const k = achKey(row);
    if (!map.has(k)) added += 1;
    map.set(k, row);
  }

  const list = [...map.values()]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, RECENT_ACH_STORE_MAX)
    .map(({ ms: _ms, ...rest }) => rest);

  return {
    list,
    added,
    changed: added > 0 || keptExisting !== existingCount,
  };
}

/** Kullanıcı doc'undaki mevcut liste (eski şema: yalnız lastAchievement) */
export function existingAchievements(d: Record<string, any>): unknown[] {
  if (Array.isArray(d.recentAchievements)) return d.recentAchievements;
  return d.lastAchievement ? [d.lastAchievement] : [];
}
