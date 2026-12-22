/** GET /api/pixel/image?sid= — oturumun o anki (pikselli) görseli; bitmişse tam hali */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { pixelImage } from "../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-img:${uid}`, 120, 60_000);
  const sid = String(getQuery(event).sid || "");
  if (!sid.startsWith(`${uid}_`) || sid.length > 160) throw createError({ statusCode: 400, statusMessage: "bad_sid" });
  const { body, type } = await pixelImage(uid, sid);
  setHeader(event, "content-type", type);
  setHeader(event, "cache-control", "private, no-store");
  return body;
});
