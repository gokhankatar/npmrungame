/** POST /api/admin/deletions/{uid} — talebi onaylar: hesap ve bütün verisi silinir, veda maili gider (yalnızca site sahibi) */
import { userCaps } from "../../../utils/modules/auth/roles";
import { requireUser } from "../../../utils/modules/auth/session";
import { approveDeletion } from "../../../utils/modules/account/accountDeletion";

export default defineEventHandler(async (event) => {
  const me = await requireUser(event);
  const { owner } = await userCaps(me);
  if (!owner) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const uid = String(getRouterParam(event, "uid") || "");
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw createError({ statusCode: 400, statusMessage: "bad_uid" });
  if (uid === me) throw createError({ statusCode: 400, statusMessage: "self" });
  return { item: await approveDeletion(uid) };
});
