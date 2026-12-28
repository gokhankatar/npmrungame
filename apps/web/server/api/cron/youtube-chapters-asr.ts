/**
 * YouTube bölüm kuyruğu cron'u: kota açılınca bekleyen üretim ve yazmaları sırayla işler. Altyazısı olmayan videoları Gemini'ye doğrudan YouTube URL'iyle
 * çözümler (indirmesiz). AĞIR iş: tur başına az video işlenir. Worker (apps/api site-cron) periyodik çağırır.
 *
 * NOT: Çözümleme birkaç dakika sürer; worker'ın 90 sn'lik cron timeout'una SIĞMAZ. Bu yüzden ağır iş
 * ARKA PLANDA çalıştırılır ve uç hemen döner. Redis kilidi (cacheSetNx) aynı anda birden çok tur /
 * replika'nın çakışmasını önler; kilit TTL'i düşerse (ör. çökme) sonraki tur devralır.
 *
 * Ses çözümleme adımı yalnızca YOUTUBE_ASR=1 iken çalışır. Yerelde çalıştırma (CLAUDE.md).
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { processChapterQueue } from "../../utils/modules/youtube-chapters/engine";
import { cacheSetNx, cacheDel } from "../../utils/infra/cache";

const LOCK_KEY = "yt-asr:lock";
const LOCK_TTL = 1200; // 20 dk — tek turun en kötü süresini kapsar; çökmede otomatik serbest kalır

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  // Zaten bir tur çalışıyorsa (başka replika/fire) çakışma — hemen çık.
  const got = await cacheSetNx(LOCK_KEY, LOCK_TTL);
  if (!got) return { started: false, busy: true };

  // Ağır iş arka planda; uç hemen döner (cron timeout'una takılmaz).
  processChapterQueue()
    .then((r) => console.log("[yt-asr-queue] tamamlandi", r))
    .catch((e) => console.error("[yt-asr-queue] calisma hata", String(e?.message || e).slice(0, 160)))
    .finally(() => cacheDel(LOCK_KEY));

  return { started: true };
});
