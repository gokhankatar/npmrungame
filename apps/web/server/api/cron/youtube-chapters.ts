/**
 * YouTube bölüm otomasyonu cron'u. Etkin kullanıcıların playlist'lerinde yeni video arar,
 * transkript + bölüm üretir; autoWrite açıksa açıklamaya yazar, değilse "generated" (onay bekler) bırakır.
 * Worker (apps/api site-cron) periyodik çağırır. Yerelde çalıştırma (CLAUDE.md).
 *
 * Örnek: curl -X POST "http://localhost:4000/api/cron/youtube-chapters" -H "Authorization: Bearer $CRON_SECRET"
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runChapterCron } from "../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return runChapterCron();
});
