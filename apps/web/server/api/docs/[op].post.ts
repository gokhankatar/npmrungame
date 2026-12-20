import { apiFetch } from "../../utils/integrations/api/apiClient";
import { accountOf, deviceOf } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

/**
 * Tarayıcının belge kapısı (app/utils/data/docs.ts) → api /v1/internal/docs/…
 * Kim olduğu jetondan gelir; kimin neyi okuyup yazabileceğine apps/api/src/modules/docs/docs.rules.ts karar verir.
 */
export default defineEventHandler(async (event) => {
  const op = getRouterParam(event, "op");
  if (op !== "get" && op !== "list" && op !== "count" && op !== "commit") throw createError({ statusCode: 404, statusMessage: "not_found" });
  setHeader(event, "cache-control", "private, no-store");
  const account = await accountOf(event);
  if (!account && getHeader(event, "authorization")) throw createError({ statusCode: 401, statusMessage: "unauthorized" });
  const write = op === "commit";
  rateLimit(`docs:${write}:${account?.uid || deviceOf(event).ip}`, write ? 240 : 900, 60_000);
  const body = await readBody(event);
  return apiFetch(`/internal/docs/${op}`, { method: "POST", body: { ...(body && typeof body === "object" ? body : {}), as: { uid: account?.uid ?? null } }, timeout: 20_000 });
});
