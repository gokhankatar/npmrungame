/**
 * Film / dizi kataloğu: TMDB'den azar azar kendi veritabanımıza. Worker 10 dakikada bir çağırır (POST, x-internal-key).
 * Ayrıntı: server/utils/modules/watch/mediaCatalog.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runMediaSync } from "../../utils/modules/watch/mediaCatalog";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runMediaSync();
});
