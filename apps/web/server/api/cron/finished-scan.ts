/**
 * Bitirilmiş ama listede olmayan oyunlar → zil bildirimi. Worker saatte bir çağırır (POST, x-internal-key).
 * Ayrıntı: server/utils/modules/library/finishedNotify.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runFinishedNotifyPass } from "../../utils/modules/library/finishedNotify";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runFinishedNotifyPass();
});
