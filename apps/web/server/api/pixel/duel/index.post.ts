/** POST /api/pixel/duel { friends: uid[], kind } — 1-5 arkadaşla 5 turluk düello açar (bir hak harcar) */
import { DUEL_KINDS, DUEL_MAX_PLAYERS, type DuelKind } from "~/utils/pixel/pixelHunt";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { createDuel } from "../../../utils/modules/pixel/pixelGame";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-duel:${uid}`, 10, 60_000);
  const body = (await readBody(event).catch(() => null)) || {};
  const friends: string[] = Array.isArray(body.friends) ? body.friends.map(String) : [];
  if (!friends.length || friends.length > DUEL_MAX_PLAYERS - 1 || friends.some((f) => !/^[\w-]{1,128}$/.test(f))) {
    throw createError({ statusCode: 400, statusMessage: "bad_players" });
  }
  const kind = (DUEL_KINDS.find((k) => k === body.kind) || "mix") as DuelKind;
  return createDuel(uid, friends, kind);
});
