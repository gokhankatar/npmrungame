/**
 * GET /api/admin/ai-usage — Gemini kullanımı (yalnızca site sahibi).
 * api/worker (rehber, video, quiz) ve sitenin kendi çağrıları (sahne, çeviri, final) ayrı Redis'te sayılır; burada toplanır.
 */
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { AI_USAGE_LAST, aiDays, aiUsageKey, parseAiUsage, type AiLastError } from "../../../../../packages/shared/src/aiUsage";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { geminiKey, MODELS } from "../../utils/integrations/gemini/gemini";
import { cacheGet, cacheHgetall } from "../../utils/infra/cache";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

type ApiUsage = { configured: boolean; days: { day: string; hash: Record<string, string> }[]; last: AiLastError | null };
const DAYS = 30;

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  if (!isChannelOwner(uid)) throw createError({ statusCode: 403, statusMessage: "forbidden" });
  rateLimit(`admin:ai-usage:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");

  const days = aiDays(DAYS);
  const [api, site, siteLast] = await Promise.all([
    apiFetch<ApiUsage>(`/admin/ai-usage?days=${DAYS}`, { event }).catch(() => null),
    Promise.all(days.map((d) => cacheHgetall(aiUsageKey(d)))),
    cacheGet<AiLastError>(AI_USAGE_LAST),
  ]);
  const apiDay = new Map((api?.days || []).map((d) => [d.day, d.hash]));
  const last = [api?.last, siteLast].filter((x): x is AiLastError => !!x?.atMs).sort((a, b) => b.atMs - a.atMs)[0] || null;
  return {
    configured: !!geminiKey() || !!api?.configured,
    apiReachable: !!api,
    models: MODELS,
    days: days.map((d, i) => parseAiUsage(d, apiDay.get(d), site[i])),
    last,
  };
});
