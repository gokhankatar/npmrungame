/**
 * Üye belgesi (registered_users) + gizli alanları (shared/privateUserFields) tek yerden okuma/yazma.
 * Gizliler PostgreSQL'de şifreli durur ve yalnızca sunucudan geçer. E-posta giriş hesabınındır: buradan yazılmaz.
 */
import { apiFetch } from "../../integrations/api/apiClient";
import { docCommit, docGet, docList, type WriteOp } from "../../infra/docStore";
import {
  isPrivateUserKey,
  PRIVATE_USER_KEYS,
  type PrivateProfile,
  type PrivateProfilePatch,
} from "../../../../shared/privateUserFields";

const userPath = (uid: string) => `/internal/users/${encodeURIComponent(uid)}`;
const docPath = (uid: string) => `registered_users/${uid}`;

export async function getUser(uid: string): Promise<Record<string, any> | null> {
  const [pub, priv] = await Promise.all([docGet(docPath(uid)), apiFetch<PrivateProfile>(`${userPath(uid)}/secrets`)]);
  return pub ? { ...pub, ...priv } : null;
}

/** registered_users listesi; istenen alanlar arasındaki gizliler kendi yerinden eklenir */
export async function listUsers(fields: string[]) {
  const names = fields.filter(isPrivateUserKey);
  const [users, byId] = await Promise.all([
    docList("registered_users", fields),
    names.length ? apiFetch<Record<string, PrivateProfile>>("/internal/users/secrets", { method: "POST", body: { names } }) : {},
  ]);
  return users.map((u) => ({ ...u, data: { ...u.data, ...(byId as Record<string, PrivateProfile>)[u.id] } as Record<string, any> }));
}

/** Üyeye yazar (undefined değer = alanı sil); extra aynı işlemde gider. Üye silinmişse hata verir */
export async function commitUser(uid: string, patch: Record<string, unknown>, { extra = [] }: { extra?: WriteOp[] } = {}): Promise<void> {
  const split = (secret: boolean) => Object.entries(patch).filter(([k]) => isPrivateUserKey(k) === secret);
  const secret = split(true), open = split(false);
  // Önce oturumlar: yenilenen anahtar eskisini geçersiz kılıyor, kaybolursa üye yeniden bağlanmak zorunda kalır
  if (secret.length) {
    await apiFetch(`${userPath(uid)}/secrets`, {
      method: "POST",
      body: { create: false, patch: Object.fromEntries(secret.map(([k, v]) => [k, v === undefined || v === "" ? null : v])) },
    });
  }
  const ops: WriteOp[] = open.length ? [{ type: "set", path: docPath(uid), data: Object.fromEntries(open), mask: open.map(([k]) => k), mustExist: true }] : [];
  await docCommit([...ops, ...extra]);
}

/** Hesap silinirken: oturumları kapanır, giriş hesabı ve yeni sistemdeki kayıtları gider */
export async function deleteUserPrivate(uid: string): Promise<void> {
  await apiFetch(userPath(uid), { method: "DELETE" });
}

const isExpiry = (k: string) => k.endsWith("ExpiresAt");

/** İstemciden gelen gizli alan değişikliği: yalnızca bilinen alanlar ve makul değerler */
export function parsePrivatePatch(body: unknown): PrivateProfilePatch {
  const out: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(body && typeof body === "object" && !Array.isArray(body) ? body : {})) {
    if (!isPrivateUserKey(k) || k === "email") throw new Error(`unknown_field`);
    if (v === null || v === "") out[k] = null;
    else if (isExpiry(k) ? typeof v === "number" && Number.isFinite(v) && v > 0 : typeof v === "string" && v.length <= (k === "phone" ? 40 : 8192))
      out[k] = v as string | number;
    else throw new Error(`invalid_field`);
  }
  return out as PrivateProfilePatch;
}

/** Değişikliği yazar, güncel gizli alanları döner (üye yoksa null) */
export async function patchPrivateProfile(uid: string, patch: PrivateProfilePatch): Promise<PrivateProfile | null> {
  if (!(await getUser(uid))) return null;
  if (Object.keys(patch).length) await commitUser(uid, Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? undefined])));
  const user = (await getUser(uid)) || {};
  return Object.fromEntries(PRIVATE_USER_KEYS.filter((k) => user[k] != null && user[k] !== "").map((k) => [k, user[k]])) as PrivateProfile;
}
