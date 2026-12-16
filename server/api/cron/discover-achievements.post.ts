/**
 * Keşfet başarım worker — dış cron her ~15 dk çağırır.
 *
 * Örnek:
 *   curl -X POST "http://localhost:4000/api/cron/discover-achievements" \
 *     -H "Authorization: Bearer $CRON_SECRET"
 *
 * Env: CRON_SECRET, FIREBASE_ADMIN_* (veya emulator), STEAM_WEB_API_KEY
 */
import { runDiscoverAchievementCron } from "../../utils/discoverAchievementCron";
import { firestoreAdminConfigured } from "../../utils/firestoreAdmin";

function readCronSecret(event: any) {
  const config = useRuntimeConfig();
  const expected = String(
    config.cronSecret || process.env.CRON_SECRET || ""
  ).trim();
  if (!expected) return { ok: false as const, reason: "cron_secret_not_configured" };

  const auth = getHeader(event, "authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : "";
  const q = getQuery(event);
  const fromQuery = String(q.secret || "").trim();
  const provided = bearer || fromQuery;
  if (!provided || provided !== expected) {
    return { ok: false as const, reason: "unauthorized" };
  }
  return { ok: true as const };
}

export default defineEventHandler(async (event) => {
  const auth = readCronSecret(event);
  if (!auth.ok) {
    throw createError({
      statusCode: auth.reason === "unauthorized" ? 401 : 503,
      statusMessage:
        auth.reason === "unauthorized"
          ? "Unauthorized"
          : "CRON_SECRET yapılandırılmamış",
    });
  }

  if (!firestoreAdminConfigured()) {
    throw createError({
      statusCode: 503,
      statusMessage: "Firestore admin yapılandırılmamış",
    });
  }

  const result = await runDiscoverAchievementCron();
  return result;
});
