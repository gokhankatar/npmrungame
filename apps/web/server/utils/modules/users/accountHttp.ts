import type { H3Event } from "h3";
import { accountFromIdToken } from "../../integrations/ga4/ga4";
import { firestoreAdminConfigured } from "../../infra/firestoreAdmin";
import { rateLimit } from "../connector/companionHttp";
import { isStaffUid } from "../auth/roles";
import type { PrivateProfilePatch } from "../../../../shared/privateUserFields";
import { syncPrivateProfile } from "./privateFields";

/** Giriş yapmış hesap (kimlik + Firebase'deki e-posta) */
export async function requireAccount(event: H3Event) {
  setHeader(event, "cache-control", "private, no-store");
  if (!firestoreAdminConfigured()) throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
  const token = /^Bearer (\S+)$/i.exec(String(getHeader(event, "authorization") || ""))?.[1] || "";
  const account = await accountFromIdToken(token);
  if (!account) throw createError({ statusCode: 401, statusMessage: "unauthorized" });
  return account;
}

export async function requireStaff(event: H3Event): Promise<string> {
  const { uid } = await requireAccount(event);
  if (!(await isStaffUid(uid))) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  return uid;
}

export async function privateProfileResponse(event: H3Event, read: () => Promise<PrivateProfilePatch> | PrivateProfilePatch) {
  const { uid, email } = await requireAccount(event);
  rateLimit(`private:${uid}`, 120, 60_000);
  const patch = await read();
  const profile = await syncPrivateProfile(uid, email, patch);
  // Kayıt sırasında üye belgesi henüz oluşmamış olabilir
  if (!profile && Object.keys(patch).length) throw createError({ statusCode: 404, statusMessage: "account_missing" });
  return { profile: profile || {} };
}
