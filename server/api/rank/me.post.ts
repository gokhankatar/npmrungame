import { requireUser } from "../../utils/modules/connector/companionHttp";
import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { computeRankForUser } from "../../utils/modules/ranking/rankRecomputeCron";

/**
 * POST /api/rank/me — oturumdaki oyuncunun Keşfet sıralama puanını (v4,
 * tüm zamanlar) sunucuda hesaplar. Panel eskiden bunu tarayıcıda 50+
 * istekle yapıyordu. Aynı oyuncu için 10 dk'da en fazla bir hesap.
 */
export default defineEventHandler(async (event) => {
  if (!firestoreAdminConfigured()) {
    throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
  }
  const uid = await requireUser(event);
  try {
    return await computeRankForUser(uid);
  } catch (e: any) {
    console.error("[rank/me] failed:", String(e?.message || e).slice(0, 160));
    throw createError({ statusCode: 502, statusMessage: "rank_failed" });
  }
});
