import type { DiscoverFeedItem } from "~/composables/social/useDiscoverSocial";

/** PSN kupa tipi — bronz / gümüş / altın / platin */
export type PsnTrophyType = "bronze" | "silver" | "gold" | "platinum";

/** Panel tarama / yazma: son X gün (çok eski kupayı recent’e yazma) */
export const RECENT_ACH_SCAN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** Keşfet / Akış başarım penceresi — son ~4 gün */
export const FEED_ACH_MAX_AGE_MS = 4 * 24 * 60 * 60 * 1000;
/** Kullanıcı doc’ta tutulacak max recent başarı */
export const RECENT_ACH_STORE_MAX = 24;
/** Akışta tek oyuncudan max başarım kartı */
export const FEED_ACH_PER_USER = 12;

export function isAchievementFresh(
  unlockedAt: string | number | null | undefined,
  now = Date.now(),
  maxAgeMs = RECENT_ACH_SCAN_WINDOW_MS
) {
  const ms =
    typeof unlockedAt === "number" ? unlockedAt : Date.parse(String(unlockedAt || ""));
  if (!Number.isFinite(ms)) return false;
  return ms <= now + 60_000 && now - ms <= maxAgeMs;
}

/** Kullanıcı / profilde gösterilen “en son kazanılan başarım” */
export type LastAchievement = {
  platform: "steam" | "psn" | "xbox" | "epic";
  name: string;
  description: string | null;
  icon: string | null;
  gameName: string;
  gameId: string;
  /** ISO-8601 */
  unlockedAt: string;
  updatedAt: string;
  /** Sadece PSN — kupa madalyası */
  trophyType?: PsnTrophyType | null;
  /** Bu oyundaki toplam başarım ilerlemesi (public profil Aktivite) */
  unlocked?: number | null;
  total?: number | null;
  completionPct?: number | null;
  /** Oyun kapağı / title icon (progress kartı) */
  gameIcon?: string | null;
  /** Global / platform nadirlik % (Steam global, Xbox rarity, PSN earned rate) */
  rarityPercent?: number | null;
  /** Xbox Gamerscore ödülü */
  gamerscore?: number | null;
  /** Epic XP ödülü */
  xp?: number | null;
};

export function parseTrophyType(raw: unknown): PsnTrophyType | null {
  const t = String(raw || "")
    .toLowerCase()
    .trim();
  if (
    t === "bronze" ||
    t === "silver" ||
    t === "gold" ||
    t === "platinum"
  ) {
    return t;
  }
  return null;
}

export function trophyTypeColor(t: PsnTrophyType | null | undefined): string {
  if (t === "platinum") return "#e8e8e8";
  if (t === "gold") return "#ffd700";
  if (t === "silver") return "#c0c0c0";
  if (t === "bronze") return "#cd7f32";
  return "#fbbf24";
}

/**
 * Steam başarım ikonları eski `/steamcommunity/public/images/apps/` yolundan
 * yeni oyunlarda (örn. PoE 2) 404 döner; `community_assets` yolu hem eski hem
 * yeni oyunlarda çalışır. Firestore'da eski yolla kayıtlı ikonları da düzeltir.
 */
export function fixSteamCommunityIcon(url: string): string {
  return url.replace(
    /^https?:\/\/(?:cdn\.cloudflare\.steamstatic\.com|cdn\.akamai\.steamstatic\.com|steamcdn-a\.akamaihd\.net|shared\.(?:cloudflare|akamai|fastly)\.steamstatic\.com)\/steamcommunity\/public\/images\/apps\//i,
    "https://shared.cloudflare.steamstatic.com/community_assets/images/apps/"
  );
}

export function parseLastAchievement(raw: unknown): LastAchievement | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const platform = String(o.platform || "");
  if (
    platform !== "steam" &&
    platform !== "psn" &&
    platform !== "xbox" &&
    platform !== "epic"
  ) {
    return null;
  }
  const name = String(o.name || "").trim();
  const gameName = String(o.gameName || "").trim();
  const unlockedAt = String(o.unlockedAt || "").trim();
  if (!name || !gameName || !unlockedAt) return null;
  const ms = Date.parse(unlockedAt);
  if (!Number.isFinite(ms)) return null;
  const unlockedRaw = Number(o.unlocked);
  const totalRaw = Number(o.total);
  const pctRaw = Number(o.completionPct);
  const unlocked =
    Number.isFinite(unlockedRaw) && unlockedRaw >= 0
      ? Math.round(unlockedRaw)
      : null;
  const total =
    Number.isFinite(totalRaw) && totalRaw > 0 ? Math.round(totalRaw) : null;
  let completionPct =
    Number.isFinite(pctRaw) && pctRaw >= 0
      ? Math.min(100, Math.round(pctRaw))
      : null;
  if (completionPct == null && unlocked != null && total) {
    completionPct = Math.round((unlocked / total) * 100);
  }
  return {
    platform,
    name,
    description: o.description != null ? String(o.description) : null,
    icon: o.icon != null ? fixSteamCommunityIcon(String(o.icon)) : null,
    gameName,
    gameId: String(o.gameId || "").trim(),
    unlockedAt,
    updatedAt: String(o.updatedAt || unlockedAt),
    trophyType: parseTrophyType(o.trophyType),
    unlocked,
    total,
    completionPct,
    gameIcon: o.gameIcon != null ? String(o.gameIcon) : null,
    rarityPercent: (() => {
      const n = Number(o.rarityPercent);
      return Number.isFinite(n) && n >= 0 ? Math.min(100, n) : null;
    })(),
    gamerscore: (() => {
      const n = Number(o.gamerscore);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    })(),
    xp: (() => {
      const n = Number(o.xp);
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    })(),
  };
}

/** Profil / feed için recentAchievements[] — lastAchievement fallback */
export function parseRecentAchievements(raw: unknown): LastAchievement[] {
  const out: LastAchievement[] = [];
  const seen = new Set<string>();
  const push = (row: LastAchievement | null) => {
    if (!row) return;
    const key = `${row.platform}|${row.gameId}|${row.name}|${row.unlockedAt}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(row);
  };
  if (Array.isArray(raw)) {
    for (const item of raw) push(parseLastAchievement(item));
  }
  return out
    .sort((a, b) => Date.parse(b.unlockedAt) - Date.parse(a.unlockedAt))
    .slice(0, RECENT_ACH_STORE_MAX);
}

export function achievementFeedKey(a: LastAchievement) {
  return `${a.platform}-${a.gameId || "g"}-${a.name}-${a.unlockedAt}`;
}

export function lastAchievementHref(a: LastAchievement) {
  if (a.platform === "steam" && a.gameId) {
    return `/dashboard/platforms/steam/games/${a.gameId}`;
  }
  if (a.platform === "psn" && a.gameId) {
    const q = new URLSearchParams();
    if (a.gameName) q.set("name", a.gameName);
    const qs = q.toString();
    return `/dashboard/platforms/playstation/games/${encodeURIComponent(a.gameId)}${qs ? `?${qs}` : ""}`;
  }
  if (a.platform === "xbox" && a.gameId) {
    return `/dashboard/platforms/xbox/games/${a.gameId}`;
  }
  if (a.platform === "epic" && a.gameId) {
    return `/dashboard/platforms/epic/games/${encodeURIComponent(a.gameId)}`;
  }
  if (a.platform === "steam") return "/dashboard/platforms/steam";
  if (a.platform === "psn") return "/dashboard/platforms/playstation";
  if (a.platform === "epic") return "/dashboard/platforms/epic";
  return "/dashboard/platforms/xbox";
}

/**
 * Son başarımı Keşfet akış kartı (DiscoverFeedRow) biçimine çevir —
 * profil ve Özet aynı platforma özel kart tasarımını kullanır.
 */
export function lastAchievementToFeedItem(
  ach: LastAchievement,
  owner: { uid: string; displayName?: string | null; photoURL?: string | null }
): DiscoverFeedItem {
  const atMs = Date.parse(ach.unlockedAt);
  const num = (n: unknown) =>
    n != null && Number.isFinite(Number(n)) ? Number(n) : null;
  return {
    id: `ach-${owner.uid}-last`,
    type: "achievement",
    uid: owner.uid,
    displayName: owner.displayName || "",
    photoURL: owner.photoURL || null,
    gameName: ach.gameName,
    platform: ach.platform,
    achievementName: ach.name,
    achievementDescription: ach.description || null,
    trophyType: ach.trophyType || null,
    rarityPercent: num(ach.rarityPercent),
    gamerscore: num(ach.gamerscore),
    xp: num(ach.xp),
    cover: ach.icon || null,
    coverCandidates: ach.icon ? [ach.icon] : [],
    atMs: Number.isFinite(atMs) ? atMs : Date.now(),
  };
}
