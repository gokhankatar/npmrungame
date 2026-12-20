/** Keşfet görünürlük — tanımsız alanlar varsayılan açık (opt-out) */
export type DiscoverPrivacy = {
  /** Keşfet’te listelen */
  visible: boolean;
  /** Steam canlı / şu an oynuyor */
  showLive: boolean;
  /** Oyun listesi kapakları (oynuyor / bitirdi) */
  showLists: boolean;
  /** Steam / PSN / YouTube rozetleri */
  showPlatforms: boolean;
};

export function discoverFlag(raw: unknown, fallback = true): boolean {
  if (raw === false || raw === 0 || raw === "false" || raw === "0") return false;
  if (raw === true || raw === 1 || raw === "true" || raw === "1") return true;
  return fallback;
}

export function resolveDiscoverPrivacy(
  data: Record<string, any> | null | undefined
): DiscoverPrivacy {
  const d = data || {};
  return {
    visible: discoverFlag(d.discoverVisible, true),
    showLive: discoverFlag(d.discoverShowLive, true),
    showLists: discoverFlag(d.discoverShowLists, true),
    showPlatforms: discoverFlag(d.discoverShowPlatforms, true),
  };
}

export function hasDiscoverPlatform(data: {
  steamId?: string | null;
  psnOnlineId?: string | null;
  youtubeChannelId?: string | null;
}): boolean {
  const steam = String(data.steamId || "").trim();
  const psn = String(data.psnOnlineId || "").trim();
  const yt = String(data.youtubeChannelId || "").trim();
  return /^\d{17}$/.test(steam) || !!psn || yt.startsWith("UC");
}
