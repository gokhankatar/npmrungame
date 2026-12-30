/** GET /api/discover/players?tab=&q=&platform=&page= — "Oyuncuları keşfet". Girişliyse ortak oyunlar ona göre hesaplanır. */
import { PLAYER_PLATFORMS, PLAYER_TABS, type PlayerPlatform, type PlayerTab } from "~/utils/social/playerDiscover";
import { accountOf } from "../../utils/modules/auth/session";
import { rateLimit, toHttpError } from "../../utils/modules/connector/companionHttp";
import { clientIp } from "../../utils/infra/ipCountry";
import { discoverPlayers } from "../../utils/modules/discover/playerDiscover";

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "private, no-store");
  const me = (await accountOf(event))?.uid || null;
  rateLimit(`discover-players:${me || clientIp(event)}`, 90, 60_000);
  const { tab, q, platform, page } = getQuery(event);
  const t = String(tab || "en-iyiler") as PlayerTab;
  const p = String(platform || "") as PlayerPlatform | "";
  if (!PLAYER_TABS.includes(t) || (p && !PLAYER_PLATFORMS.includes(p))) throw createError({ statusCode: 400, statusMessage: "bad_request" });
  try {
    return await discoverPlayers(me, { tab: t, platform: p, q: String(q || "").trim().slice(0, 40), page: Math.min(500, Math.max(0, Math.floor(Number(page) || 0))) });
  } catch (e) {
    return toHttpError(e);
  }
});
