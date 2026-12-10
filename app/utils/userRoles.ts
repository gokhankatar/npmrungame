import { isChannelOwner } from "~/utils/channelOwnerGames";

/** Kanal sahibi hariç atanabilir roller */
export type AppUserRole = "user" | "manager";

export function normalizeAppRole(raw: unknown): AppUserRole {
  const v = String(raw || "")
    .trim()
    .toLowerCase();
  if (v === "manager" || v === "yonetici" || v === "yönetici" || v === "admin") {
    return "manager";
  }
  return "user";
}

export function isAppManager(
  uid: string | null | undefined,
  role: unknown
): boolean {
  if (!uid || isChannelOwner(uid)) return false;
  return normalizeAppRole(role) === "manager";
}

/** Owner veya yönetici — Admin menüsünü görür */
export function canAccessAdminArea(
  uid: string | null | undefined,
  role: unknown
): boolean {
  if (!uid) return false;
  if (isChannelOwner(uid)) return true;
  return normalizeAppRole(role) === "manager";
}

export const APP_ROLE_OPTIONS: Array<{
  value: AppUserRole;
  labelTr: string;
  labelEn: string;
}> = [
  { value: "user", labelTr: "Kullanıcı", labelEn: "User" },
  { value: "manager", labelTr: "Yönetici", labelEn: "Manager" },
];
