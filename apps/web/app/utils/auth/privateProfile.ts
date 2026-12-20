import type { AuthUser } from "~/data/session";
import type { PrivateProfile, PrivateProfilePatch } from "~~/shared/privateUserFields";

/**
 * Üyenin gizli alanları (e-posta, telefon, platform oturumları) belge deposunda değildir;
 * yalnızca kendi oturumuyla sunucudan alınır ve oraya yazılır.
 */
type Session = Pick<AuthUser, "getIdToken"> | null | undefined;

async function call<T>(user: Session, url: string, opts: Record<string, unknown> = {}): Promise<T> {
  if (!user) throw new Error(tt("Oturum bulunamadı"));
  return (await $fetch(url, {
    timeout: 15_000,
    ...opts,
    headers: { Authorization: `Bearer ${await user.getIdToken()}` },
  })) as T;
}

export const loadPrivateProfile = async (user: Session) =>
  (await call<{ profile: PrivateProfile }>(user, "/api/account/private")).profile;

/** null = alanı sil. Güncel gizli alanları döner. */
export const savePrivateProfile = async (user: Session, patch: PrivateProfilePatch) =>
  (await call<{ profile: PrivateProfile }>(user, "/api/account/private", { method: "POST", body: patch })).profile;

/** Yönetim: üye kimliği → e-posta */
export const fetchUserEmails = async (user: Session) =>
  (await call<{ emails: Record<string, string> }>(user, "/api/admin/user-emails")).emails;

export const deleteUserPrivate = (user: Session, uid: string) =>
  call<{ ok: boolean }>(user, "/api/admin/user-private", { method: "DELETE", query: { uid } });
