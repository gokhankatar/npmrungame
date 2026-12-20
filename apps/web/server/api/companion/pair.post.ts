import { createPairCode, isPlatform } from "../../utils/modules/connector/companion";
import { requireUser } from "../../utils/modules/auth/session";
import { assertCompanionAvailable, rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";

/** Oturum açmış kullanıcı için tek kullanımlık, 10 dk geçerli eşleştirme kodu üretir. */
export default defineEventHandler(async (event) => {
  assertCompanionAvailable(event);
  const uid = await requireUser(event);
  rateLimit(`pair:${uid}`, 10, 10 * 60 * 1000);
  const body = await readBody(event).catch(() => ({}));
  const platform = body?.platform;
  if (!isPlatform(platform)) throw createError({ statusCode: 400, statusMessage: "bad_platform" });
  try {
    return await createPairCode(uid, platform);
  } catch (e) {
    toHttpError(e);
  }
});
