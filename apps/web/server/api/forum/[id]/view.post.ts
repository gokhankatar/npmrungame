/** POST /api/forum/:id/view → görüntülenme +1. Aynı kişi aynı konuyu saatte bir kez saydırır; IP yalnızca özet olarak bir saat durur */
import { createHash } from "node:crypto";
import { cacheSetNx } from "../../../utils/infra/cache";
import { clientIp } from "../../../utils/infra/ipCountry";
import { apiFetch } from "../../../utils/integrations/api/apiClient";
import { assertSameSite } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { forumTarget } from "../../../utils/modules/forum/forum";

export default defineEventHandler(async (event) => {
  assertSameSite(event);
  const { id } = forumTarget({ type: "topic", id: getRouterParam(event, "id") });
  const ip = clientIp(event);
  rateLimit(`forum-view:${ip}`, 60, 60_000);
  const who = createHash("sha256").update(`${ip}|${getHeader(event, "user-agent") || ""}`).digest("hex").slice(0, 24);
  if (await cacheSetNx(`forum:view:${id}:${who}`, 3600)) await apiFetch(`/internal/forum/${id}/view`, { method: "POST" });
  return { ok: true };
});
