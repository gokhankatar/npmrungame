/**
 * GET /api/pixel/image?sid= — günün görseli oturumunun o anki (pikselli) görseli; bitmişse tam hali
 * GET /api/pixel/image?duel=&round= — düellonun açık turu (pikselli) ya da bitmiş bir turu (tam)
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { duelImage, pixelImage } from "../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-img:${uid}`, 120, 60_000);
  const q = getQuery(event);
  const duel = String(q.duel || "");
  let out: { body: Buffer; type: string };
  if (duel) {
    if (!/^[\w-]{6,16}$/.test(duel)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
    const round = q.round == null || q.round === "" ? undefined : Number(q.round);
    if (round != null && !Number.isInteger(round)) throw createError({ statusCode: 400, statusMessage: "bad_round" });
    out = await duelImage(uid, duel, round);
  } else {
    const sid = String(q.sid || "");
    if (!sid.startsWith(`${uid}_`) || sid.length > 160) throw createError({ statusCode: 400, statusMessage: "bad_sid" });
    out = await pixelImage(uid, sid);
  }
  setHeader(event, "content-type", out.type);
  setHeader(event, "cache-control", "private, no-store");
  return out.body;
});
