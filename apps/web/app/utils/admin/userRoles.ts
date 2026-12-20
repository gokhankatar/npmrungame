import { isChannelOwner } from "~/utils/games/channelOwnerGames";

/**
 * Kanal sahibi hariç atanabilir roller
 *  - manager: yönetici (admin menüsü)
 *  - senior:  üst yönetici (yönetici yetkileri + site trafiği)
 */
export type AppUserRole = "user" | "manager" | "senior";

export function normalizeAppRole(raw: unknown): AppUserRole {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (
    v === "senior" ||
    v === "ust_yonetici" ||
    v === "üst_yönetici" ||
    v === "ust yonetici" ||
    v === "üst yönetici" ||
    v === "super_manager"
  ) {
    return "senior";
  }
  if (v === "manager" || v === "yonetici" || v === "yönetici" || v === "admin") {
    return "manager";
  }
  return "user";
}

/** Owner olmayan yönetici ya da üst yönetici */
export function isAppManager(
  uid: string | null | undefined,
  role: unknown
): boolean {
  if (!uid || isChannelOwner(uid)) return false;
  const r = normalizeAppRole(role);
  return r === "manager" || r === "senior";
}

/** Owner olmayan üst yönetici */
export function isSeniorManager(
  uid: string | null | undefined,
  role: unknown
): boolean {
  if (!uid || isChannelOwner(uid)) return false;
  return normalizeAppRole(role) === "senior";
}

/** Owner, yönetici veya üst yönetici — Admin menüsünü görür */
export function canAccessAdminArea(
  uid: string | null | undefined,
  role: unknown
): boolean {
  if (!uid) return false;
  if (isChannelOwner(uid)) return true;
  return normalizeAppRole(role) !== "user";
}

/** Site trafiği sayfası: owner veya üst yönetici */
export function canViewSiteTraffic(
  uid: string | null | undefined,
  role: unknown
): boolean {
  if (!uid) return false;
  if (isChannelOwner(uid)) return true;
  return normalizeAppRole(role) === "senior";
}

export const APP_ROLE_OPTIONS: Array<{
  value: AppUserRole;
  labelTr: string;
  labelEn: string;
}> = [
  { value: "user", labelTr: "Kullanıcı", labelEn: "User" },
  { value: "manager", labelTr: "Yönetici", labelEn: "Manager" },
  { value: "senior", labelTr: "Üst yönetici", labelEn: "Senior manager" },
];

export function roleLabelTr(role: unknown): string {
  return (
    APP_ROLE_OPTIONS.find((o) => o.value === normalizeAppRole(role))
      ?.labelTr || "Kullanıcı"
  );
}

export function roleIcon(role: unknown): string {
  const r = normalizeAppRole(role);
  if (r === "senior") return "mdi-shield-star-outline";
  if (r === "manager") return "mdi-shield-account-outline";
  return "mdi-account-outline";
}
