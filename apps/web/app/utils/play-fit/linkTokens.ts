/**
 * Hesap bağlama jetonları: her platform üye başına bir kez, kalıcı (30 günde yenilenmez).
 * Hesap kaldırılınca geri alınmaz, yeniden bağlanınca tekrar verilmez. Yazan: server/utils/modules/play-fit/linkTokens.ts
 */
export const LINK_TOKENS = { youtube: 150, psn: 100, nintendo: 100, epic: 75, steam: 50, xbox: 50, ubisoft: 50 } as const;
export type LinkPlatform = keyof typeof LINK_TOKENS;
export const LINK_PLATFORMS = Object.keys(LINK_TOKENS) as LinkPlatform[];
export const LINK_TOKENS_TOTAL = LINK_PLATFORMS.reduce((n, p) => n + LINK_TOKENS[p], 0);

export const LINK_NAMES: Record<LinkPlatform, string> = { youtube: "YouTube", psn: "PlayStation", nintendo: "Nintendo", epic: "Epic Games", steam: "Steam", xbox: "Xbox", ubisoft: "Ubisoft" };

/** platform → verilen jeton ve anı */
export type LinkGrants = Partial<Record<LinkPlatform, { n: number; at: number }>>;

/** Jeton talebi: bekliyor ya da reddedildi */
export type LinkClaimState = "wait" | "no";
export type LinkClaimRow = { uid: string; platform: LinkPlatform; atMs: number; name: string; photo: string | null; /** Hesap hâlâ bağlı mı */ linked: boolean; /** Aynı hesap başka üyeye jeton kazandırdı */ used: boolean };

/** play_fit belgesindeki `links` alanı */
export function parseLinks(raw: unknown): LinkGrants {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  return Object.fromEntries(LINK_PLATFORMS.filter((p) => Number(src[p]?.n) > 0).map((p) => [p, { n: Number(src[p].n), at: Number(src[p].at) || 0 }]));
}
export const linkTokensOf = (raw: unknown) => Object.values(parseLinks(raw)).reduce((n, x) => n + x!.n, 0);
