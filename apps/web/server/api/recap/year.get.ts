import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { requireUser } from "../../utils/modules/auth/session";
import { yearRecap } from "../../utils/modules/recap/yearRecap";

/** GET /api/recap/year[?fresh=1] → RecapData | { open: false } — oturumdaki üyenin yıl özeti verisi */
export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  const fresh = getQuery(event).fresh === "1";
  if (fresh) rateLimit(`recap:${uid}`, 6, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const r = await yearRecap(uid, fresh);
  return r ? { open: true, ...r } : { open: false };
});
