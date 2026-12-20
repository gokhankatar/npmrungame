/**
 * Keşfet sıralama puanı (v4) — arka plan yeniden hesap. Upstash QStash her ~15 dk
 * çağırır; her oyuncu en fazla RANK_EVERY_MS'de (varsayılan 2 sa) bir hesaplanır.
 * Detay: docs/discover-cron.md
 *
 *   curl -X POST "http://localhost:4000/api/cron/rank-recompute" \
 *     -H "Authorization: Bearer $CRON_SECRET"
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";
import { runRankRecomputeCron } from "../../utils/modules/ranking/rankRecomputeCron";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  if (!firestoreAdminConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "Firestore admin yapılandırılmamış",
    });
  }
  return runRankRecomputeCron();
});
