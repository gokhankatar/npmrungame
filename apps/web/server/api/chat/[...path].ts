import { docGet } from "../../utils/infra/docStore";
import { apiFetch } from "../../utils/integrations/api/apiClient";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";

const PATH = /^([A-Za-z0-9_-]{1,128})(?:\/(state|messages|messages\/[A-Za-z0-9_-]{1,64}))?$/;
const ROUTES = ["GET list", "GET thread", "POST messages", "DELETE message", "POST state"];

/**
 * Üyenin kendi mesajları → api /v1/internal/chat/{ben}…
 * GET /api/chat · GET /api/chat/{uid} · POST {uid}/messages · DELETE {uid}/messages/{id} · POST {uid}/state
 * Kim olduğu oturumdan gelir, adresten değil. Yalnızca kabul edilmiş arkadaşa yazılır.
 */
export default defineEventHandler(async (event) => {
  const path = (getRouterParam(event, "path", { decode: true }) || "").replace(/\/$/, "");
  const [, other, rest] = path.match(PATH) || [];
  const route = `${event.method} ${!path ? "list" : !other ? "?" : !rest ? "thread" : rest.startsWith("messages/") ? "message" : rest}`;
  if (!ROUTES.includes(route)) throw createError({ statusCode: 404, statusMessage: "not_found" });
  const me = await requireUser(event);
  setHeader(event, "Cache-Control", "private, no-store");
  const base = `/internal/chat/${encodeURIComponent(me)}`;
  if (event.method === "GET") {
    rateLimit(`chat-read:${me}`, 240, 60_000);
    return apiFetch(path ? `${base}/${path}` : base);
  }
  const send = route === "POST messages";
  rateLimit(send ? `chat-send:${me}` : `chat:${me}`, send ? 60 : 120, 60_000);
  if (send) {
    const status = (await docGet(`registered_users/${me}/social/${other}`))?.status;
    if (status !== "accepted") throw createError({ statusCode: 403, statusMessage: "not_friends" });
  }
  const body = event.method === "POST" ? await readBody(event) : undefined;
  return (await apiFetch(`${base}/${path}`, { method: event.method as "POST" | "DELETE", body })) ?? { ok: true };
});
