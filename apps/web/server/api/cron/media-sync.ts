/**
 * Film / dizi kataloğu: TMDB'den azar azar kendi veritabanımıza. Worker 10 dakikada bir çağırır (POST, x-internal-key).
 * Senkrondan artan sürede sahne araması için özet vektörleri hesaplanır (sceneSearch.ts).
 * Ayrıntı: server/utils/modules/watch/mediaCatalog.ts
 */
import { assertCronRequest } from "../../utils/infra/cronAuth";
import { runMediaSync } from "../../utils/modules/watch/mediaCatalog";
import { runEmbedSync } from "../../utils/modules/watch/sceneSearch";

/** Worker isteği 90 sn'de keser; senkron 40 sn kullanır, kalan pay vektörlere */
const TOTAL_MS = 80_000;

export default defineEventHandler(async (event) => {
  assertCronRequest(event);
  const started = Date.now();
  const sync = await runMediaSync();
  const embed = await runEmbedSync(TOTAL_MS - (Date.now() - started)).catch((e) => ({ error: String(e?.message || e).slice(0, 200) }));
  return { ...sync, embed };
});
