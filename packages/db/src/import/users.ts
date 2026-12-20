import type { Backup } from "./backup.js";

/** Hesabın çekirdek alanları; profilin kalanı kendi adımında taşınır */
export function userRows(b: Backup) {
  // E-posta artık user_private'ta; eski yedeklerde registered_users'ta
  const emails = new Map(b.in("user_private").map(({ id, data: d }) => [id, d.email]));
  return b.in("registered_users").map(({ id, data: d }) => ({
    id,
    email: String(emails.get(id) || d.email || "") || null,
    displayName: d.displayName ? String(d.displayName) : null,
    createdAt: d.createdAt as Date,
    updatedAt: d.updatedAt as Date,
    lastSeenAt: (d.lastSeenAt as Date | undefined) ?? null,
  }));
}
