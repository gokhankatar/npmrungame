/** POST /api/pixel/duel/:id/move { ref?, text?, skip? } — sırası gelenin tahmini ya da pası */
import { requireUser } from "../../../../utils/modules/auth/session";
import { rateLimit } from "../../../../utils/modules/connector/companionHttp";
import { duelMove } from "../../../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-move:${uid}`, 40, 60_000);
  const id = String(getRouterParam(event, "id") || "");
  if (!/^[\w-]{6,16}$/.test(id)) throw createError({ statusCode: 400, statusMessage: "bad_id" });
  const body = (await readBody(event).catch(() => null)) || {};
  const ref = typeof body.ref === "string" && /^[gmt]\d{1,10}$/.test(body.ref) ? body.ref : undefined;
  return duelMove(uid, id, { ref, text: typeof body.text === "string" ? body.text : "", skip: body.skip === true });
});
