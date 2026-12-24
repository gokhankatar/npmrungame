/**
 * GET /api/identity/me[?fresh=1] — giriş yapmış üyenin Oyuncu Kimliği kartı (bağlı tüm platformlar).
 * Hata: 404 no_platforms (hiç platform bağlı değil) · 422 no_games
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { cachedIdentity, FRESH_MIN_GAP_MS, IdentityError, memberIdentity } from "../../utils/modules/identity/memberIdentity";

const STATUS = { no_platforms: 404, no_games: 422 } as const;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`identity:${uid}`, 10, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  let fresh = getQuery(event).fresh === "1";
  if (fresh) {
    const hit = await cachedIdentity(uid);
    if (hit && Date.now() - hit.at < FRESH_MIN_GAP_MS) fresh = false;
  }
  try {
    return await memberIdentity(uid, { fresh });
  } catch (e: any) {
    if (e instanceof IdentityError) throw createError({ statusCode: STATUS[e.code], statusMessage: e.code, data: { code: e.code } });
    console.error("[identity]", String(e?.message || e).slice(0, 200));
    throw createError({ statusCode: 502, statusMessage: "failed", data: { code: "failed" } });
  }
});
