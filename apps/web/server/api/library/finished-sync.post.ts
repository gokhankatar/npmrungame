/**
 * POST /api/library/finished-sync { ids: number[] } — seçilen oyunları Bitirdiklerim'e ekler.
 * Yalnızca sunucunun taramasında "bitmiş" çıkan oyunlar yazılır.
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { FINISHED_MAX, syncFinished } from "../../utils/modules/library/finishedSync";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`finished-sync:${uid}`, 6, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event)) || {};
  const ids = (Array.isArray(body.ids) ? body.ids : [])
    .map(Number)
    .filter((n: number) => Number.isSafeInteger(n) && n > 0)
    .slice(0, FINISHED_MAX);
  if (!ids.length) return { added: [] };
  return syncFinished(uid, ids);
});
