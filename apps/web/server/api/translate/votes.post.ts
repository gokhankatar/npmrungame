/** POST /api/translate/votes { gameId } → oy ver ya da oyunu başka oyuna taşı (üye ya da misafir) */
import { clientIp } from "../../utils/infra/ipCountry";
import { assertSameSite } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { castVote } from "../../utils/modules/translate/votes";

export default defineEventHandler(async (event) => {
  assertSameSite(event);
  rateLimit(`translate-vote:${clientIp(event)}`, 10, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const id = Number((await readBody(event).catch(() => null))?.gameId);
  if (!Number.isSafeInteger(id) || id <= 0) throw createError({ statusCode: 400, statusMessage: "bad_game" });
  return castVote(event, id);
});
