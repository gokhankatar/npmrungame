/**
 * Üyenin yalnızca kendisinin (ve sunucunun) görebileceği alanlar. registered_users herkese açık
 * okunduğu için orada DURMAZ; user_private/{uid} içinde saklanır ve oraya hiçbir istemci erişemez.
 * firestore.rules → privateUserKeys() ile aynı olmalı.
 */
export const PRIVATE_TOKEN_KEYS = [
  "psnAccessToken",
  "psnRefreshToken",
  "psnTokenExpiresAt",
  "psnRefreshTokenExpiresAt",
  "xboxAccessToken",
  "xboxRefreshToken",
  "xboxTokenExpiresAt",
  "youtubeAccessToken",
  "youtubeRefreshToken",
  "youtubeTokenExpiresAt",
] as const;

export const PRIVATE_USER_KEYS = ["email", "phone", ...PRIVATE_TOKEN_KEYS] as const;

export type PrivateUserKey = (typeof PRIVATE_USER_KEYS)[number];
/** İstemcinin değiştirebildiği alanlar; e-posta yalnızca Firebase oturumundan alınır. null → sil */
export type PrivateProfilePatch = Partial<Record<Exclude<PrivateUserKey, "email">, string | number | null>>;
export type PrivateProfile = Partial<Record<PrivateUserKey, string | number>>;

const KEYS = new Set<string>(PRIVATE_USER_KEYS);
export const isPrivateUserKey = (k: string): k is PrivateUserKey => KEYS.has(k);
