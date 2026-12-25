/**
 * Sunucu alarmı: worker 5 dakikada bir çağırır (POST, x-internal-key).
 * Ayrıntı: server/utils/modules/ops/serverAlarm.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runServerAlarm } from "../../utils/modules/ops/serverAlarm";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runServerAlarm();
});
