/**
 * POST /api/games/covers { names: string[] } → { covers: { [ad]: url | null } }
 * Liste kartında görseli yatay olan oyunlar için IGDB'nin dikey kapağı (ayrıntı: portraitCovers.ts).
 */
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { requireUser } from "../../utils/modules/auth/session";
import { portraitCovers } from "../../utils/modules/library/portraitCovers";

const MAX = 60;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`covers:${uid}`, 30, 60_000);
  const body = await readBody<{ names?: unknown }>(event).catch(() => null);
  const names = [...new Set((Array.isArray(body?.names) ? body!.names : []).map((n) => String(n || "").trim().slice(0, 200)).filter(Boolean))].slice(0, MAX);
  setHeader(event, "Cache-Control", "private, no-store");
  if (!names.length) return { covers: {} };
  return { covers: Object.fromEntries(await portraitCovers(names)) };
});
