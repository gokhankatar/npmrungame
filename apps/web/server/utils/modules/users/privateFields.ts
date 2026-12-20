import { adminConfig, fsCommit, fsGet, fsList, type AdminConfig, type WriteOp } from "../../infra/firestoreAdmin";
import {
  isPrivateUserKey,
  PRIVATE_USER_KEYS,
  type PrivateProfile,
  type PrivateProfilePatch,
} from "../../../../shared/privateUserFields";

/**
 * Üye belgesi + gizli alanları (shared/privateUserFields) tek yerden okuma/yazma.
 * Eski kayıtlarda gizli alan hâlâ registered_users'ta olabilir: okurken oradan tamamlanır,
 * yazarken yeni yerine taşınıp eskisi aynı işlemde silinir.
 */
export const USER_PRIVATE_COLL = "user_private";
const publicPath = (uid: string) => `registered_users/${uid}`;
const privatePath = (uid: string) => `${USER_PRIVATE_COLL}/${uid}`;

export async function fsGetUser(uid: string, cfg: AdminConfig = adminConfig()): Promise<Record<string, any> | null> {
  const [pub, priv] = await Promise.all([fsGet(publicPath(uid), cfg), fsGet(privatePath(uid), cfg)]);
  return pub ? { ...pub, ...priv } : null;
}

/** registered_users listesi; istenen alanlar arasındaki gizliler user_private'tan eklenir */
export async function fsListUsers(fields: string[], cfg: AdminConfig = adminConfig()) {
  const secret = fields.filter(isPrivateUserKey);
  const [users, privs] = await Promise.all([
    fsList("registered_users", fields, cfg),
    secret.length ? fsList(USER_PRIVATE_COLL, secret, cfg) : [],
  ]);
  const byId = new Map(privs.map((p) => [p.id, p.data]));
  return users.map((u) => ({ ...u, data: { ...u.data, ...byId.get(u.id) } }));
}

/** Üyeye yazılacak alanları doğru belgelere böler (undefined değer = alanı sil). Üye silinmişse hiçbiri yazılmaz. */
export function userWriteOps(uid: string, patch: Record<string, unknown>): WriteOp[] {
  const keys = Object.keys(patch);
  if (!keys.length) return [];
  const secret = keys.filter(isPrivateUserKey);
  const pick = (ks: string[]) => Object.fromEntries(ks.map((k) => [k, patch[k]]));
  const ops: WriteOp[] = [
    {
      type: "set",
      path: publicPath(uid),
      data: pick(keys.filter((k) => !isPrivateUserKey(k))),
      updateMask: keys,
      mustExist: true,
    },
  ];
  if (secret.length) ops.push({ type: "set", path: privatePath(uid), data: pick(secret), updateMask: secret });
  return ops;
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

/** Değişikliği yazar, e-postayı Firebase oturumundakiyle eşitler; güncel gizli alanları döner (üye yoksa null) */
export async function syncPrivateProfile(
  uid: string,
  email: string | null,
  patch: PrivateProfilePatch = {},
  cfg: AdminConfig = adminConfig()
): Promise<PrivateProfile | null> {
  const user = await fsGetUser(uid, cfg);
  if (!user) return null;
  const next: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) next[k] = v ?? undefined;
  if (email && user.email !== email) next.email = email;
  await fsCommit(userWriteOps(uid, next), cfg);
  const merged: Record<string, any> = { ...user, ...next };
  return Object.fromEntries(
    PRIVATE_USER_KEYS.filter((k) => merged[k] != null && merged[k] !== "").map((k) => [k, merged[k]])
  ) as PrivateProfile;
}
