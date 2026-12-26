/**
 * GET /api/hoks-poks/lookup?q=<oyun adı> — HOKS POKS: oyunun süre/tür/kritik puanı kartı.
 * Jeton: Ne oynasam havuzu (1 jeton = HOKS_ROUNDS_PER_TOKEN sorgu). Oyun bulunamazsa hak düşmez.
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { hoksDetail, hoksStory, resolveHoks } from "../../utils/modules/hoks-poks/hoksPoks";
import { hoksCredits, HOKS_ROUNDS_PER_TOKEN, takeHoksRound } from "../../utils/modules/hoks-poks/hoksPoksQuota";
import { fitMe } from "../../utils/modules/play-fit/playFitQuota";

async function quotaOf(uid: string) {
  const [rounds, me] = await Promise.all([hoksCredits(uid), fitMe(uid)]);
  return { rounds, perToken: HOKS_ROUNDS_PER_TOKEN, tokens: me.left, renewAt: me.renewAt, unlimited: !!me.unlimited };
}

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`hoks:${uid}`, 30, 60_000);
  const query = getQuery(event);
  const idParam = Math.floor(Number(query.id) || 0);
  const q = String(query.q || "").trim().slice(0, 120);
  const lang = String(query.lang) === "tr" ? "tr" : "en";
  if (!q && idParam <= 0) throw createError({ statusCode: 400, statusMessage: "query_required" });

  // Listeden seçildiyse id doğrudan gelir (kesin eşleşme); yoksa addan çöz
  const id = idParam > 0 ? idParam : await resolveHoks(q);
  if (!id) return { found: false, quota: await quotaOf(uid) };

  await takeHoksRound(uid); // hak yoksa 403 no_rights
  const game = await hoksDetail(id);
  if (game) game.story = await hoksStory(id, lang); // Türkçe modda çevrilmiş özet
  return { found: !!game, game: game ?? undefined, quota: await quotaOf(uid) };
});
