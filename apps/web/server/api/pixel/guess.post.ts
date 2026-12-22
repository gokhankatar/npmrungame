/** POST /api/pixel/guess { sid, ref?, text?, skip? } — bir tahmin; oyun bitince cevap da döner */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { guess } from "../../utils/modules/pixel/pixelGame";

const SID = /^[\w-]{1,128}_(d\d{4}-\d{2}-\d{2}|x[\w-]{6,16}_[0-4])$/;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-guess:${uid}`, 40, 60_000);
  const body = (await readBody(event).catch(() => null)) || {};
  const sid = String(body.sid || "");
  if (!SID.test(sid) || !sid.startsWith(`${uid}_`)) throw createError({ statusCode: 400, statusMessage: "bad_sid" });
  const ref = typeof body.ref === "string" && /^[gmt]\d{1,10}$/.test(body.ref) ? body.ref : undefined;
  return guess(uid, sid, { ref, text: typeof body.text === "string" ? body.text : "", skip: body.skip === true });
});
