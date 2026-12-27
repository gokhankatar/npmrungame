/** Panele girince bir kez gösterilen özellik duyuruları */
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";

export type FeatureAnnouncementBuiltIn = {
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
  /** Kuyrukta en öne alınır (büyük duyurular) */
  priority?: boolean;
  /** Dokunulmazsa bu kadar ms sonra kendiliğinden kapanır (okundu sayılır) */
  autoCloseMs?: number;
  /** İkonlu maddeler (gövdenin altında) */
  steps?: { icon: string; key: string }[];
  /** İkon yerine 3D illüstrasyon sahnesi */
  art?: "relax" | "fit" | "youtube";
};

/** Owner’ın Firestore’dan yayınladığı duyuru */
export type SiteFeatureAnnouncement = {
  id: string;
  active: boolean;
  icon: string;
  accent: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaTo: string;
  secondaryLabel: string;
  secondaryTo: string;
  createdAtMs: number;
  /** Kullanıcıda bu alan doluysa gösterme (örn. xboxXuid) */
  hideIfField: string;
};

/** Popup’ta gösterilen çözülmüş metin */
export type FeatureAnnouncementDisplay = {
  id: string;
  icon: string;
  accent: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaTo: string;
  secondaryLabel?: string;
  secondaryTo?: string;
  autoCloseMs?: number;
  steps?: { icon: string; text: string }[];
  art?: "relax" | "fit" | "youtube";
};

export const FEATURE_ANNOUNCE_DOC = "feature_announcements";

export const FEATURE_ANNOUNCE_ICONS = [
  "mdi-rocket-launch",
  "mdi-cellphone-link",
  "mdi-new-box",
  "mdi-star-four-points",
  "mdi-puzzle",
  "mdi-microsoft-xbox",
  "mdi-steam",
  "mdi-sony-playstation",
  EPIC_GAMES_ICON,
  "mdi-nintendo-switch",
  "mdi-account-group",
  "mdi-compass-outline",
  "mdi-shield-check",
  "mdi-gift-outline",
  "mdi-lightning-bolt",
  "mdi-party-popper",
  "mdi-update",
  "mdi-home-plus-outline",
  "mdi-trophy-outline",
  "mdi-gamepad-variant-outline",
] as const;

export const FEATURE_ANNOUNCE_ACCENTS = [
  "#34d399",
  "#107c10",
  "#3b82f6",
  "#a78bfa",
  "#f59e0b",
  "#f43f5e",
] as const;

/**
 * Kod içi duyurular (geriye uyum).
 * Yeni büyük güncellemeler için owner paneli → Duyurular kullan.
 */
export const FEATURE_ANNOUNCEMENTS: FeatureAnnouncementBuiltIn[] = [
  {
    id: "youtube-chapters-2026-12",
    icon: "mdi-youtube",
    accent: "#ef4444",
    titleKey: "panel.announce.ytc.title",
    bodyKey: "panel.announce.ytc.body",
    ctaLabelKey: "panel.announce.ytc.cta",
    ctaTo: "/dashboard/platforms/youtube/chapters",
    priority: true,
    art: "youtube",
    // Özellik şimdilik yalnızca kanal sahibine açık; jeton sistemiyle herkese açılınca bu satır kaldırılacak
    hideIf: (user) => !isChannelOwner(String(user?.uid || "")),
    steps: [
      { icon: "mdi-closed-caption-outline", key: "panel.announce.ytc.s1" },
      { icon: "mdi-format-title", key: "panel.announce.ytc.s2" },
      { icon: "mdi-youtube", key: "panel.announce.ytc.s3" },
    ],
  },
  {
    id: "play-fit-2026-12",
    icon: "mdi-auto-fix",
    accent: "#34d399",
    titleKey: "panel.announce.fit.title",
    bodyKey: "panel.announce.fit.body",
    ctaLabelKey: "panel.announce.fit.cta",
    ctaTo: "/dashboard/ne-oynasam?mod=oner",
    priority: true,
    art: "fit",
    steps: [
      { icon: "mdi-heart-pulse", key: "panel.announce.fit.s1" },
      { icon: "mdi-clock-check-outline", key: "panel.announce.fit.s2" },
      { icon: "mdi-gamepad-variant-outline", key: "panel.announce.fit.s3" },
    ],
  },
  {
    id: "auto-tracking-2026-12",
    icon: "mdi-robot-happy-outline",
    accent: "#34d399",
    titleKey: "panel.announce.auto.title",
    bodyKey: "panel.announce.auto.body",
    ctaLabelKey: "panel.announce.auto.cta",
    ctaTo: "/dashboard/playing",
    priority: true,
    autoCloseMs: 15_000,
    art: "relax",
  },
  {
    id: "xbox-link-2026-03",
    icon: "mdi-microsoft-xbox",
    accent: "#107c10",
    titleKey: "panel.announce.xbox.title",
    bodyKey: "panel.announce.xbox.body",
    ctaLabelKey: "panel.announce.xbox.cta",
    ctaTo: "/dashboard/account?tab=platforms",
    secondaryLabelKey: "panel.announce.xbox.hub",
    secondaryTo: "/dashboard/platforms/xbox",
    hideIf: (user) => Boolean(String(user?.xboxXuid || "").trim()),
  },
];

export function storageKeyForSeen(uid: string) {
  return `npmrungame.featureSeen.${uid}`;
}

/** Depolama kapalıysa (gizli pencere vb.) en azından bu oturumda tekrar gösterilmesin */
const sessionSeen = new Map<string, Set<string>>();

export function readSeenFeatureIds(uid: string): string[] {
  if (!import.meta.client || !uid) return [];
  return [...new Set([...readStoredSeen(uid), ...(sessionSeen.get(uid) || [])])];
}

export function writeSeenFeatureIds(uid: string, ids: string[]) {
  if (!import.meta.client || !uid) return;
  sessionSeen.set(uid, new Set(ids));
  try {
    localStorage.setItem(storageKeyForSeen(uid), JSON.stringify(ids));
  } catch {
    /* depolama kapalı ya da dolu */
  }
}

export function clearSeenFeatureIds(uid: string) {
  sessionSeen.delete(uid);
  try {
    localStorage.removeItem(storageKeyForSeen(uid));
  } catch {
    /* depolama kapalı */
  }
}

function readStoredSeen(uid: string): string[] {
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
  writeSeenFeatureIds(uid, [...new Set([...readSeenFeatureIds(uid), featureId])]);
}

export function newFeatureAnnounceId() {
  return `ann_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function sanitizeSiteFeatureAnnouncement(
  raw: unknown
): SiteFeatureAnnouncement | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = String(row.id || "").trim();
  const title = String(row.title || "").trim().slice(0, 120);
  const body = String(row.body || "").trim().slice(0, 800);
  if (!id || !title || !body) return null;
  const iconRaw = String(row.icon || "mdi-rocket-launch").trim();
  const icon = FEATURE_ANNOUNCE_ICONS.includes(
    iconRaw as (typeof FEATURE_ANNOUNCE_ICONS)[number]
  )
    ? iconRaw
    : "mdi-rocket-launch";
  const accentRaw = String(row.accent || "#34d399").trim();
  const accent = FEATURE_ANNOUNCE_ACCENTS.includes(
    accentRaw as (typeof FEATURE_ANNOUNCE_ACCENTS)[number]
  )
    ? accentRaw
    : /^#[0-9a-fA-F]{6}$/.test(accentRaw)
      ? accentRaw
      : "#34d399";
  let ctaTo = String(row.ctaTo || "/dashboard").trim() || "/dashboard";
  if (!ctaTo.startsWith("/")) ctaTo = `/${ctaTo}`;
  let secondaryTo = String(row.secondaryTo || "").trim();
  if (secondaryTo && !secondaryTo.startsWith("/")) {
    secondaryTo = `/${secondaryTo}`;
  }
  return {
    id,
    active: row.active !== false,
    icon,
    accent,
    title,
    body,
    ctaLabel: String(row.ctaLabel || tt("İncele")).trim().slice(0, 40) || tt("İncele"),
    ctaTo,
    secondaryLabel: String(row.secondaryLabel || "").trim().slice(0, 40),
    secondaryTo,
    createdAtMs: Number(row.createdAtMs) || Date.now(),
    hideIfField: String(row.hideIfField || "").trim().slice(0, 64),
  };
}

export function parseSiteFeatureAnnouncements(
  raw: Record<string, unknown> | null | undefined
): SiteFeatureAnnouncement[] {
  if (!raw || !Array.isArray(raw.items)) return [];
  const out: SiteFeatureAnnouncement[] = [];
  for (const item of raw.items) {
    const row = sanitizeSiteFeatureAnnouncement(item);
    if (row) out.push(row);
  }
  return out.sort((a, b) => b.createdAtMs - a.createdAtMs);
}
