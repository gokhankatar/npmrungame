/**
 * GET /api/admin/server-status — sunucunun son durumu (yalnızca site sahibi).
 * Veriyi sunucudaki docker/server-status.sh 5 dakikada bir Redis'e yazar; yoksa { missing: true }.
 * Ek olarak: son yedek (docker/db-backup.sh), dış servis sayacı (7 gün) ve etkin alarmlar.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { cacheGet } from "../../utils/infra/cache";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { API_DAILY_LIMIT, API_SERVICES, apiUsageDays } from "../../utils/infra/apiUsage";
import { alarmState } from "../../utils/modules/ops/serverAlarm";
import { queueOverview } from "../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`admin:server:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const [rawStatus, rawBackup, rawUsage, alarms, chapterQueue] = await Promise.all([
    cacheGet<Record<string, unknown>>("server:status:v1"),
    cacheGet<Record<string, unknown>>("server:backup:v1").catch(() => null),
    apiUsageDays(7).catch(() => []),
    alarmState().catch(() => ({ checkedAt: null, active: [] })),
    queueOverview(100).catch(() => null),
  ]);
  let status: Record<string, unknown> | null = rawStatus;
  let backup = rawBackup;
  let usage = rawUsage;
  // Yerelde toplayıcı yok: geliştirmede sayfayı örnek veriyle doldur (canlıda bu dal tamamen elenir).
  if (import.meta.dev && !status) {
    const { devSampleStatus, devSampleBackup, devSampleUsageDays } = await import("../../utils/modules/ops/devServerSample");
    const now = Date.now();
    status = devSampleStatus(now) as unknown as Record<string, unknown>;
    if (!backup) backup = devSampleBackup(now) as unknown as Record<string, unknown>;
    if (!usage.some((d) => Object.keys(d.calls || {}).length)) usage = devSampleUsageDays(now);
  }
  const extra = { backup, apiUsage: { days: usage, services: API_SERVICES, limits: API_DAILY_LIMIT }, alarms, chapterQueue };
  return status ? { status, ...extra } : { missing: true, ...extra };
});
