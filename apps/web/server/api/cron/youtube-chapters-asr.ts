/**
 * YouTube bölüm ASR kuyruğu cron'u. Altyazısı olmayan videolar için sesi indirip (yt-dlp) Gemini ile
 * çözümler. AĞIR iş: tur başına az video işlenir. Worker (apps/api site-cron) periyodik çağırır.
 * Yalnızca YOUTUBE_ASR=1 iken çalışır. Yerelde çalıştırma (CLAUDE.md).
 *
 * Örnek: curl -X POST "http://localhost:4000/api/cron/youtube-chapters-asr" -H "Authorization: Bearer $CRON_SECRET"
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { processAsrQueue } from "../../utils/modules/youtube-chapters/engine";

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  return processAsrQueue();
});
