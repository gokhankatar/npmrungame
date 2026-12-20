import { adminConfig } from "../../infra/firestoreAdmin";

const SENIOR_ROLES = new Set([
  "senior",
  "ust_yonetici",
  "üst_yönetici",
  "ust yonetici",
  "üst yönetici",
  "super_manager",
]);

/**
 * Kullanıcı "üst yönetici" mi?
 * registered_users/{uid}.role alanını Firestore REST ile okur. Doküman herkese açık
 * okunabilir (kurallar: allow read) ve `role` alanını yalnızca owner değiştirebilir;
 * bu yüzden servis hesabı gerekmez ve değer güvenilirdir.
 */
export async function isSeniorUid(uid: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid)) return false;
  const { projectId } = adminConfig();
  try {
    const doc = await $fetch<{
      fields?: { role?: { stringValue?: string } };
    }>(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/(default)/documents/registered_users/${encodeURIComponent(
        uid
      )}?mask.fieldPaths=role`
    );
    const role = String(doc?.fields?.role?.stringValue || "")
      .trim()
      .toLowerCase();
    return SENIOR_ROLES.has(role);
  } catch {
    return false;
  }
}
