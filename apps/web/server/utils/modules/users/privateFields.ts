import { apiFetch } from "../../integrations/api/apiClient";
import { adminConfig, fsCommit, fsGet, fsList, fsQueryEq, type AdminConfig, type WriteOp } from "../../infra/firestoreAdmin";
import {
  isPrivateUserKey,
  PRIVATE_USER_KEYS,
  type PrivateProfile,
  type PrivateProfilePatch,
  type PrivateUserKey,
} from "../../../../shared/privateUserFields";

/**
 * Üye belgesi + gizli alanları (shared/privateUserFields) tek yerden okuma/yazma.
 * Gizli alanların yeri SECRETS_BACKEND ile seçilir: "firestore" user_private/{uid} (eski), "api" PostgreSQL'de şifreli,
 * "both" geçiş: ikisine yazılır, eskiden okunur (yenilenen platform oturumu kopyalama sırasında kaybolmasın).
 */
const mode = () => String(process.env.SECRETS_BACKEND || "firestore");
const secretsPath = (uid: string) => `/internal/users/${encodeURIComponent(uid)}/secrets`;
const USER_PRIVATE_COLL = "user_private";
const publicPath = (uid: string) => `registered_users/${uid}`;
const privatePath = (uid: string) => `${USER_PRIVATE_COLL}/${uid}`;

export async function fsGetUser(uid: string, cfg: AdminConfig = adminConfig()): Promise<Record<string, any> | null> {
  const [pub, priv] = await Promise.all([
    fsGet(publicPath(uid), cfg),
    mode() === "api" ? apiFetch<PrivateProfile>(secretsPath(uid)) : fsGet(privatePath(uid), cfg),
  ]);
  return pub ? { ...pub, ...priv } : null;
}

/** registered_users listesi; istenen alanlar arasındaki gizliler kendi yerinden eklenir */
export async function fsListUsers(fields: string[], cfg: AdminConfig = adminConfig()) {
  const secret = fields.filter(isPrivateUserKey);
  const [users, byId] = await Promise.all([fsList("registered_users", fields, cfg), listSecrets(secret, cfg)]);
  return users.map((u) => ({ ...u, data: { ...u.data, ...byId.get(u.id) } }));
}

async function listSecrets(names: PrivateUserKey[], cfg: AdminConfig): Promise<Map<string, Record<string, any>>> {
  if (!names.length) return new Map();
  if (mode() === "api") return new Map(Object.entries(await apiFetch<Record<string, PrivateProfile>>("/internal/users/secrets", { method: "POST", body: { names } })));
  return new Map((await fsList(USER_PRIVATE_COLL, names, cfg)).map((p) => [p.id, p.data]));
}

/** undefined ya da boş değer = sil */
const saveSecrets = (uid: string, patch: Record<string, unknown>, create = false) =>
  apiFetch(secretsPath(uid), {
    method: "POST",
    body: { create, patch: Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined || v === "" ? null : v])) },
  });

/**
 * Üyeye yazar (undefined değer = alanı sil); extra aynı Firestore işleminde gider. Üye silinmişse hata verir.
 * create: gizli kayıt yoksa açılabilir (yalnızca oturumu doğrulanmış üye için)
 */
export async function commitUser(
  uid: string,
  patch: Record<string, unknown>,
  { extra = [], cfg = adminConfig(), create = false }: { extra?: WriteOp[]; cfg?: AdminConfig; create?: boolean } = {}
): Promise<void> {
  const secret = Object.fromEntries(Object.entries(patch).filter(([k]) => isPrivateUserKey(k)));
  const hasSecret = Object.keys(secret).length > 0;
  if (mode() === "api") {
    // Önce oturumlar: yenilenen anahtar eskisini geçersiz kılıyor, kaybolursa üye yeniden bağlanmak zorunda kalır
    if (hasSecret) await saveSecrets(uid, secret, create);
    patch = Object.fromEntries(Object.entries(patch).filter(([k]) => !isPrivateUserKey(k)));
  }
  const ops = [...userWriteOps(uid, patch), ...extra];
  if (ops.length) await fsCommit(ops, cfg);
  if (mode() === "both" && hasSecret) await saveSecrets(uid, secret, create).catch(() => {}); // apiFetch günlüğe yazar; kopya betiği farkı yakalar
}

/** Hesap silinirken gizli kayıt ve yeni sistemdeki her şey */
export async function deleteUserPrivate(uid: string): Promise<void> {
  if (mode() !== "firestore") await apiFetch(`/internal/users/${encodeURIComponent(uid)}`, { method: "DELETE" });
  await fsCommit([{ type: "delete", path: privatePath(uid) }]);
}

export async function emailTaken(email: string): Promise<boolean> {
  if (mode() === "api") return (await apiFetch<{ taken: boolean }>("/internal/users/by-email", { method: "POST", body: { email } })).taken;
  const rows = await Promise.all([USER_PRIVATE_COLL, "registered_users"].map((c) => fsQueryEq(c, "email", email)));
  return rows.some((r) => r.length > 0);
}

/** Üyeye yazılacak alanları doğru belgelere böler (undefined değer = alanı sil). Üye silinmişse hiçbiri yazılmaz. */
function userWriteOps(uid: string, patch: Record<string, unknown>): WriteOp[] {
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
  await commitUser(uid, next, { cfg, create: true });
  const merged: Record<string, any> = { ...user, ...next };
  return Object.fromEntries(
    PRIVATE_USER_KEYS.filter((k) => merged[k] != null && merged[k] !== "").map((k) => [k, merged[k]])
  ) as PrivateProfile;
}
