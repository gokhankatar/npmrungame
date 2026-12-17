import { requireUser } from "../../utils/companionHttp";
import { firestoreAdminConfigured } from "../../utils/firestoreAdmin";
import { computeBadgesForUser } from "../../utils/badgeCron";

/**
 * POST /api/badges/me — oturumdaki oyuncunun rozetlerini sunucuda hesaplar
 * (panel açılınca; aynı oyuncu için 10 dk'da en fazla bir hesap).
 */
export default defineEventHandler(async (event) => {
  if (!firestoreAdminConfigured()) {
    throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
  }
  const uid = await requireUser(event);
  try {
    return await computeBadgesForUser(uid);
  } catch (e: any) {
    console.error("[badges/me] failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "badges_failed" });
  }
});
