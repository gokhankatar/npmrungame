/** Arkadaş durumu ve oyun saatleri — sunucu ve arayüzün ortak tipleri */
export type FriendPlatform = "steam" | "psn" | "xbox" | "epic" | "nintendo";

/** playing: şu an oyunda · online: sitede ya da Steam'de çevrimiçi · away: seenMs'te son görüldü */
export type FriendStatus = {
  state: "playing" | "online" | "away";
  game?: string;
  platform?: FriendPlatform;
  /** Oyunun görseli (Steam başlık görseli ya da konsolun verdiği kapak) */
  image?: string | null;
  sinceMs?: number | null;
  seenMs: number | null;
};

export type FriendHoursRow = { uid: string; name: string; photo: string | null; minutes: number; platform: FriendPlatform };

export const FRIEND_PLATFORMS: Record<FriendPlatform, { icon: string; label: string }> = {
  steam: { icon: "mdi-steam", label: "Steam" },
  psn: { icon: "mdi-sony-playstation", label: "PlayStation" },
  xbox: { icon: "mdi-microsoft-xbox", label: "Xbox" },
  epic: { icon: "mdi-controller-classic", label: "Epic Games" },
  nintendo: { icon: "mdi-nintendo-switch", label: "Nintendo" },
};

/** Son görülme en fazla 10 dakikada bir yazılır; biraz payla hâlâ sitede sayılır */
export const SITE_ONLINE_MS = 12 * 60_000;
