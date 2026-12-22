/** GET /api/pixel/search?q=&kind=game|film|series — tahmin kutusunun önerileri (yalnızca ad) */
import type { PixelKind } from "~/utils/pixel/pixelHunt";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { searchPool } from "../../utils/modules/pixel/pixelPool";

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`pixel-search:${uid}`, 120, 60_000);
  const q = getQuery(event);
  const kind = (["game", "film", "series"] as const).find((k) => k === q.kind) as PixelKind | undefined;
  if (!kind) throw createError({ statusCode: 400, statusMessage: "bad_kind" });
  return searchPool(String(q.q || "").slice(0, 80), kind);
});
