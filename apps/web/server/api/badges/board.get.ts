import type { BadgeBoard } from "~/utils/badges/badges";
import { cacheGet } from "../../utils/infra/cache";
import { BADGE_BOARD_KEY } from "../../utils/modules/badges/badgeCron";

/**
 * GET /api/badges/board — rozet tablosu (kim hangi kademede, nadirlik).
 * Rank cron'u 2 saatte bir yazar; Firestore'a gitmez.
 */
export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=900");
  const board = await cacheGet<BadgeBoard>(BADGE_BOARD_KEY).catch(() => null);
  return board || ({ atMs: 0, total: 0, badges: {} } satisfies BadgeBoard);
});
