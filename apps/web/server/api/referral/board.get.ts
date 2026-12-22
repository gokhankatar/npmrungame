/** GET /api/referral/board?page=1 — oyun hediyesi sıralaması, herkese açık (giriş gerekmez; üye kimliği dönmez) */
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { publicGiftBoard } from "../../utils/modules/referral/referral";

export default defineEventHandler(async (event) => {
  const ip = getRequestIP(event, { xForwardedFor: true }) || "?";
  rateLimit(`referral-board:${ip}`, 60, 60_000);
  setHeader(event, "Cache-Control", "public, max-age=30");
  return publicGiftBoard(Number(getQuery(event).page) || 1);
});
