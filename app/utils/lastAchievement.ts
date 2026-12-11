/** Kullanıcı / profilde gösterilen “en son kazanılan başarım” */
export type LastAchievement = {
  platform: "steam" | "psn" | "xbox";
  name: string;
  description: string | null;
  icon: string | null;
  gameName: string;
  gameId: string;
  /** ISO-8601 */
  unlockedAt: string;
  updatedAt: string;
};

export function parseLastAchievement(raw: unknown): LastAchievement | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const platform = String(o.platform || "");
  if (platform !== "steam" && platform !== "psn" && platform !== "xbox") {
    return null;
  }
  const name = String(o.name || "").trim();
  const gameName = String(o.gameName || "").trim();
  const unlockedAt = String(o.unlockedAt || "").trim();
  if (!name || !gameName || !unlockedAt) return null;
  const ms = Date.parse(unlockedAt);
  if (!Number.isFinite(ms)) return null;
  return {
    platform,
    name,
    description: o.description != null ? String(o.description) : null,
    icon: o.icon != null ? String(o.icon) : null,
    gameName,
    gameId: String(o.gameId || "").trim(),
    unlockedAt,
    updatedAt: String(o.updatedAt || unlockedAt),
  };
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
  if (a.platform === "steam") return "/dashboard/platforms/steam";
  if (a.platform === "psn") return "/dashboard/platforms/playstation";
  return "/dashboard/platforms/xbox";
}
