/**
 * Hesap silme talepleri: `account_deletions/{uid}` (tarayıcıya kapalı; yalnızca bu sunucu yazar).
 * Üye talep eder (hesabı açık kalır, iptal edebilir) → site sahibi onaylar → api bütün veriyi siler → veda maili.
 * Onaylanan talep kaydı yönetim geçmişi için durur (ad, nedenler, tarih; e-posta tutulmaz).
 */
import type { DeleteReason, DeletionRequest } from "~/utils/account/deletion";
import { docCommit, docGet, docList } from "../../infra/docStore";
import { apiFetch } from "../../integrations/api/apiClient";
import { sendFarewell } from "../auth/authMail";
import { getUser } from "../users/privateFields";

const path = (uid: string) => `account_deletions/${uid}`;
const nameOf = (d: Record<string, any> | null) => String(d?.displayName || d?.username || "").trim().slice(0, 80) || "Oyuncu";
const photoOf = (d: Record<string, any> | null) => (d?.avatarUrl || d?.photoURL || null) as string | null;

export async function getDeletion(uid: string): Promise<DeletionRequest | null> {
  return ((await docGet(path(uid))) as DeletionRequest | null) || null;
}

export async function requestDeletion(uid: string, input: { reasons: DeleteReason[]; other: string }): Promise<DeletionRequest> {
  const profile = await docGet(`registered_users/${uid}`);
  const rec: DeletionRequest = { uid, name: nameOf(profile), photo: photoOf(profile), reasons: input.reasons, other: input.other, at: Date.now(), status: "pending" };
  await docCommit([{ type: "set", path: path(uid), data: rec as unknown as Record<string, unknown> }]);
  return rec;
}

/** Yalnızca bekleyen talep iptal edilir */
export async function cancelDeletion(uid: string): Promise<boolean> {
  const rec = await getDeletion(uid);
  if (!rec || rec.status !== "pending") return false;
  await docCommit([{ type: "delete", path: path(uid) }]);
  return true;
}

export async function listDeletions(): Promise<DeletionRequest[]> {
  const rows = await docList("account_deletions");
  return rows.map((r) => r.data as unknown as DeletionRequest).sort((a, b) => (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) || b.at - a.at);
}

/**
 * Onay: e-posta silinmeden önce okunur, api hesabı ve veriyi siler, kayıt "approved" olur, sonra veda maili.
 * Mail gitmezse silme geri alınmaz; kayıtta mailed: false görünür.
 */
export async function approveDeletion(uid: string): Promise<DeletionRequest> {
  const rec = await getDeletion(uid);
  if (!rec) throw createError({ statusCode: 404, statusMessage: "not_found" });
  if (rec.status !== "pending") throw createError({ statusCode: 409, statusMessage: "not_pending" });
  const user = await getUser(uid).catch(() => null);
  const email = String(user?.email || "").trim();
  const name = user ? nameOf(user) : rec.name;

  await apiFetch(`/internal/auth/${encodeURIComponent(uid)}`, { method: "DELETE", timeout: 30_000 });

  let mailed = false;
  if (email) {
    try {
      await sendFarewell(email, name);
      mailed = true;
    } catch (e) {
      console.warn("[account-deletion] veda maili gitmedi:", (e as Error)?.message);
    }
  }
  const done: DeletionRequest = { ...rec, name, status: "approved", decidedAt: Date.now(), mailed };
  await docCommit([{ type: "set", path: path(uid), data: done as unknown as Record<string, unknown> }]);
  return done;
}
