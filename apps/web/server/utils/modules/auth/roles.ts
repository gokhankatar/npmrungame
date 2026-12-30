import type { H3Event } from "h3";
import { capsFor, normalizeRolePerms, ROLE_CAPS, staffKind, type RoleCap, type RolePerms } from "../../../../../../packages/shared/src/rolePerms";
import { docCommit, docGet } from "../../infra/docStore";
import { requireUser } from "./session";
import { SERVER_OWNER_UID } from "../../integrations/ga4/ga4";

const SENIOR_ROLES = new Set([
  "senior",
  "ust_yonetici",
  "üst_yönetici",
  "ust yonetici",
  "üst yönetici",
  "super_manager",
]);
/** firestore.rules → isManager() ile aynı */
const STAFF_ROLES = new Set(["manager", "yonetici", "yönetici", "admin", "senior"]);

/** registered_users/{uid}.role — yalnızca owner değiştirebildiği için değer güvenilirdir */
async function roleOf(uid: string): Promise<string> {
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid)) return "";
  const d = await docGet(`registered_users/${uid}`).catch(() => null);
  return String(d?.role || "").trim();
}

/** Kullanıcı "üst yönetici" mi? */
export async function isSeniorUid(uid: string): Promise<boolean> {
  return SENIOR_ROLES.has((await roleOf(uid)).toLowerCase());
}

/** Forumda 24 saatte açılabilecek konu: moderatör 10, yönetici 5, üye 1; site sahibi sınırsız (null) */
export async function forumTopicsPerDay(uid: string): Promise<number | null> {
  if (uid === SERVER_OWNER_UID) return null;
  return { senior: 10, manager: 5, member: 1 }[staffKind(await roleOf(uid)) ?? "member"];
}

/** Site sahibi ya da yönetici mi? */
export async function isStaffUid(uid: string): Promise<boolean> {
  return uid === SERVER_OWNER_UID || STAFF_ROLES.has(await roleOf(uid));
}

/* ---------------------------------------------------------------- rol yetkileri (rolePerms) */

export const ROLE_PERMS_PATH = "ops/role_permissions";
let permsCache: { at: number; perms: RolePerms } | null = null;

/** Site sahibinin yetki tablosu; değişiklik en geç 30 sn'de her kopyada geçerli olur */
export async function rolePerms(fresh = false): Promise<RolePerms> {
  if (!fresh && permsCache && Date.now() - permsCache.at < 30_000) return permsCache.perms;
  const perms = normalizeRolePerms(await docGet(ROLE_PERMS_PATH).catch(() => null));
  permsCache = { at: Date.now(), perms };
  return perms;
}

export async function saveRolePerms(perms: RolePerms): Promise<void> {
  const clean = normalizeRolePerms(perms);
  await docCommit([{ type: "set", path: ROLE_PERMS_PATH, data: { ...clean, updatedAtMs: Date.now() } }]);
  permsCache = { at: Date.now(), perms: clean };
}

/** Kişinin açık yetkileri; site sahibi hepsi */
export async function userCaps(uid: string): Promise<{ owner: boolean; caps: RoleCap[] }> {
  if (uid === SERVER_OWNER_UID) return { owner: true, caps: [...ROLE_CAPS] };
  return { owner: false, caps: capsFor(await roleOf(uid), await rolePerms()) };
}

export async function hasCap(uid: string, cap: RoleCap): Promise<boolean> {
  return (await userCaps(uid)).caps.includes(cap);
}

/** Giriş + yetki; yoksa 403 */
export async function requireCap(event: H3Event, cap: RoleCap): Promise<string> {
  const uid = await requireUser(event);
  if (!(await hasCap(uid, cap))) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  return uid;
}
