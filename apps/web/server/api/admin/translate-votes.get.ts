/**
 * Çeviri oylaması, yönetim (yalnızca site sahibi):
 * GET /api/admin/translate-votes                → oyunlar ve özet sayılar
 * GET /api/admin/translate-votes?game=1&page=2  → o oyuna kimler oy verdi (20'şer)
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import type { VoteAdmin, VoterPage } from "~/utils/translate/votes";
import { memberCard, translateUser } from "../../utils/modules/translate/translate";
import { voteOverview, votersOf } from "../../utils/modules/translate/votes";

export default defineEventHandler(async (event): Promise<VoteAdmin | VoterPage> => {
  if (!isChannelOwner(await translateUser(event))) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  const q = getQuery(event);
  const game = Number(q.game);
  if (!Number.isInteger(game) || game <= 0) return voteOverview();
  const d = await votersOf(game, Math.max(1, Math.floor(Number(q.page)) || 1));
  const uids = d.votes.flatMap((v) => v.uid || []);
  return { ...d, people: Object.fromEntries(await Promise.all(uids.map(async (uid) => [uid, await memberCard(uid)] as const))) };
});
