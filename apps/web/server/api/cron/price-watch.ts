/**
 * Radar fiyat alarmı → zil bildirimi. Worker 3 saatte bir çağırır (POST, x-internal-key).
 * Ayrıntı: server/utils/modules/radar/priceWatch.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runPriceWatch } from "../../utils/modules/radar/priceWatch";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runPriceWatch();
});
