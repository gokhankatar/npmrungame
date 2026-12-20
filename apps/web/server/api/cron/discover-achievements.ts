/**
 * Keşfet başarım worker — Upstash QStash her ~5 dk çağırır (POST).
 * GET de kabul edilir (Vercel Cron GET atar). Detay: docs/discover-cron.md
 *
 * Örnek:
 *   curl -X POST "http://localhost:4000/api/cron/discover-achievements" \
 *     -H "Authorization: Bearer $CRON_SECRET"
 *
 * Env: CRON_SECRET, FIREBASE_ADMIN_* (veya emulator), STEAM_WEB_API_KEY,
 *      opsiyonel DISCOVER_CRON_BUDGET_MS (varsayılan 40000)
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runDiscoverAchievementCron } from "../../utils/modules/discover/discoverAchievementCron";
import { firestoreAdminConfigured } from "../../utils/infra/firestoreAdmin";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  if (!firestoreAdminConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "Firestore admin yapılandırılmamış",
    });
  }
  return runDiscoverAchievementCron();
});
