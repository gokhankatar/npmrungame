/**
 * Radar çıkış tarihi takibi → tarih + zil bildirimi. Worker 6 saatte bir çağırır (POST, x-internal-key).
 * Ayrıntı: server/utils/modules/radar/releaseWatch.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runReleaseWatch } from "../../utils/modules/radar/releaseWatch";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runReleaseWatch();
});
