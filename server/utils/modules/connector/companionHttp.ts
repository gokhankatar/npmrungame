import type { H3Event } from "h3";
import { CompanionError, isPlatform } from "./companion";
import { firestoreAdminConfigured } from "../../infra/firestoreAdmin";
import { uidFromIdToken } from "../../integrations/ga4/ga4";
import type { Platform } from "../../../../shared/platforms/types";

/** Özellik bayrağı + sunucu yapılandırması (yoksa 404/503, sahte başarı yok) */
export function assertCompanionAvailable(event: H3Event) {
  const cfg = useRuntimeConfig(event) as any;
  if (!cfg.enableCompanionSync) throw createError({ statusCode: 404, statusMessage: "disabled" });
  if (!firestoreAdminConfigured()) throw createError({ statusCode: 503, statusMessage: "firestore_admin_not_configured" });
}

export async function requireUser(event: H3Event): Promise<string> {
  const auth = String(getHeader(event, "authorization") || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const uid = await uidFromIdToken(token);
  if (!uid) throw createError({ statusCode: 401, statusMessage: "unauthorized" });
  return uid;
}

export function platformParam(event: H3Event): Platform {
  const p = getRouterParam(event, "platform");
  if (!isPlatform(p)) throw createError({ statusCode: 404, statusMessage: "unknown_platform" });
  return p;
}

/** CompanionError → HTTP hatası (ayrıntı sızdırmadan) */
export function toHttpError(e: unknown): never {
  if (e instanceof CompanionError) {
    throw createError({ statusCode: e.status, statusMessage: e.code });
  }
  if ((e as any)?.statusCode) throw e;
  // yalnızca hata türü loglanır (anahtar/token değeri içermez) → Vercel günlüğünde teşhis için
  console.error("[companion] server_error:", String((e as any)?.message || e).slice(0, 160));
  throw createError({ statusCode: 500, statusMessage: "server_error" });
}

const hits = new Map<string, { n: number; reset: number }>();
/** Basit bellek içi sınırlayıcı (tek örnek); kaba kuvveti yavaşlatır */
export function rateLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return;
  }
  h.n++;
  if (h.n > max) throw createError({ statusCode: 429, statusMessage: "rate_limited" });
}
