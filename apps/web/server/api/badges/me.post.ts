import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { computeBadgesForUser } from "../../utils/modules/badges/badgeCron";

/**
 * POST /api/badges/me — oturumdaki oyuncunun rozetlerini sunucuda hesaplar
 * (panel açılınca; aynı oyuncu için 10 dk'da en fazla bir hesap).
 * ?fresh=1: puan ya da öneri yeni gönderildi, bekletmeden hesapla (saatte en fazla 6).
 */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const force = getQuery(event).fresh === "1";
  if (force) rateLimit(`badges-fresh:${uid}`, 6, 60 * 60_000);
  try {
    return await computeBadgesForUser(uid, { force });
  } catch (e: any) {
    console.error("[badges/me] failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "badges_failed" });
  }
});
