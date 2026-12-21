/**
 * GET /api/library/finished-sync[?fresh=1] — bitirdiği halde Bitirdiklerim'de olmayan oyunlar (özet sayfası uyarısı).
 * Tarama 6 saat saklanır; fresh ile yeniden yapılır (dakikada bir).
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { finishedCandidates } from "../../utils/modules/library/finishedSync";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const fresh = getQuery(event).fresh === "1";
  if (fresh) rateLimit(`finished-sync:fresh:${uid}`, 1, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  return finishedCandidates(uid, fresh);
});
