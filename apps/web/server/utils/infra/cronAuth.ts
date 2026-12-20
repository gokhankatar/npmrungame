/**
 * /api/cron/* ortak yetki: `Authorization: Bearer <CRON_SECRET>` (QStash
 * `Upstash-Forward-Authorization` ile iletir) veya `?secret=`. GET + POST kabul.
 */
import type { H3Event } from "h3";

export function assertCronRequest(event: H3Event) {
  const method = event.method;
  if (method !== "GET" && method !== "POST") {
    throw createError({ statusCode: 405, statusMessage: "Method Not Allowed" });
  }
  const config = useRuntimeConfig();
  const expected = String(config.cronSecret || process.env.CRON_SECRET || "").trim();
  if (!expected) {
    throw createError({ statusCode: 503, statusMessage: "CRON_SECRET yapılandırılmamış" });
  }
  const auth = getHeader(event, "authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const provided = bearer || String(getQuery(event).secret || "").trim();
  if (!provided || provided !== expected) {
    throw createError({ statusCode: 401, statusMessage: "Unauthorized" });
  }
}
