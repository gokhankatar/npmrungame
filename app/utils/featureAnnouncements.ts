/** Panele girince bir kez gösterilen özellik duyuruları */

export type FeatureAnnouncement = {
  id: string;
  icon: string;
  accent: string;
  titleKey: string;
  bodyKey: string;
  ctaLabelKey: string;
  ctaTo: string;
  secondaryLabelKey?: string;
  secondaryTo?: string;
  /** true ise duyuru gösterilmez (örn. Xbox zaten bağlı) */
  hideIf?: (user: Record<string, unknown> | null | undefined) => boolean;
};

/**
 * Yeni duyuru eklerken: yeni `id` kullan.
 * Kullanıcı o id’yi kapatınca bir daha görmez.
 */
export const FEATURE_ANNOUNCEMENTS: FeatureAnnouncement[] = [
  {
    id: "xbox-link-2026-03",
    icon: "mdi-microsoft-xbox",
    accent: "#107c10",
    titleKey: "panel.announce.xbox.title",
    bodyKey: "panel.announce.xbox.body",
    ctaLabelKey: "panel.announce.xbox.cta",
    ctaTo: "/dashboard/account",
    secondaryLabelKey: "panel.announce.xbox.hub",
    secondaryTo: "/dashboard/platforms/xbox",
    hideIf: (user) => Boolean(String(user?.xboxXuid || "").trim()),
  },
];

export function storageKeyForSeen(uid: string) {
  return `npmrungame.featureSeen.${uid}`;
}

export function readSeenFeatureIds(uid: string): string[] {
  if (!import.meta.client || !uid) return [];
  try {
    const raw = localStorage.getItem(storageKeyForSeen(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((x) => String(x)).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function markFeatureSeen(uid: string, featureId: string) {
  if (!import.meta.client || !uid || !featureId) return;
  const next = new Set(readSeenFeatureIds(uid));
  next.add(featureId);
  localStorage.setItem(storageKeyForSeen(uid), JSON.stringify([...next]));
}
