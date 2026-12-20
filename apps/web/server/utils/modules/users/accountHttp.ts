import type { H3Event } from "h3";
import { rateLimit } from "../connector/companionHttp";
import { isStaffUid } from "../auth/roles";
import { requireUser } from "../auth/session";
import type { PrivateProfilePatch } from "../../../../shared/privateUserFields";
import { patchPrivateProfile } from "./privateFields";

export async function requireStaff(event: H3Event): Promise<string> {
  const uid = await requireUser(event);
  if (!(await isStaffUid(uid))) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  return uid;
}

export async function privateProfileResponse(event: H3Event, read: () => Promise<PrivateProfilePatch> | PrivateProfilePatch) {
  const uid = await requireUser(event);
  rateLimit(`private:${uid}`, 120, 60_000);
  const patch = await read();
  const profile = await patchPrivateProfile(uid, patch);
  if (!profile && Object.keys(patch).length) throw createError({ statusCode: 404, statusMessage: "account_missing" });
  return { profile: profile || {} };
}
