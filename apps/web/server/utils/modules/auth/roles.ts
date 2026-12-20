import { fsGet } from "../../infra/firestoreAdmin";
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
  const d = await fsGet(`registered_users/${uid}`).catch(() => null);
  return String(d?.role || "").trim();
}

/** Kullanıcı "üst yönetici" mi? */
export async function isSeniorUid(uid: string): Promise<boolean> {
  return SENIOR_ROLES.has((await roleOf(uid)).toLowerCase());
}

/** Site sahibi ya da yönetici mi? */
export async function isStaffUid(uid: string): Promise<boolean> {
  return uid === SERVER_OWNER_UID || STAFF_ROLES.has(await roleOf(uid));
}
