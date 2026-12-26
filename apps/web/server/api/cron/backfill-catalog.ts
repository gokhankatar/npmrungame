/**
 * Boşta katalog doldurma cron'u. Sunucu sakinken sistemde adı geçen ama bitirme süresi (IGDB ttb)
 * eksik oyunları kendi PostgreSQL'imize doldurur; günde bir sahibine özet mail. Worker periyodik çağırır.
 *
 * Ağır iş (IGDB rate-limit'li) worker'ın 90sn timeout'una takılmasın diye ARKA PLANDA; uç hemen döner.
 * Redis kilidi çakışmayı önler. docs/bosta-veri-doldurma-plani.md. Yerelde çalıştırma (CLAUDE.md).
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { cacheSetNx, cacheDel } from "../../utils/infra/cache";
import { runCatalogBackfill } from "../../utils/modules/catalog/backfill";

const LOCK_KEY = "backfill:lock";
const LOCK_TTL = 600; // 10 dk

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  const got = await cacheSetNx(LOCK_KEY, LOCK_TTL);
  if (!got) return { started: false, busy: true };

  runCatalogBackfill()
    .then((r) => console.log("[backfill] tamamlandi", r))
    .catch((e) => console.error("[backfill] calisma hata", String(e?.message || e).slice(0, 160)))
    .finally(() => cacheDel(LOCK_KEY));

  return { started: true };
});
