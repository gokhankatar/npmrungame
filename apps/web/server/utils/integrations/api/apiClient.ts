/**
 * Kendi api'mize (apps/api) sunucudan sunucuya istek. Adres ve anahtar ortamdan gelir:
 * API_URL (ör. http://api:3001) ve INTERNAL_API_KEY.
 */
import type { H3Event } from "h3";

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: Record<string, unknown>;
  /** Verilirse oyuncunun oturumu da iletilir; api jetonu kendisi doğrular */
  event?: H3Event;
  timeout?: number;
};

export async function apiFetch<T>(path: string, { method = "GET", body, event, timeout = 10_000 }: Options = {}): Promise<T> {
  const base = String(process.env.API_URL || "").replace(/\/$/, "");
  if (!base) throw createError({ statusCode: 503, statusMessage: "api_not_configured" });
  const auth = event && getHeader(event, "authorization");
  try {
    return (await $fetch(`${base}/v1${path}`, {
      method,
      body,
      headers: { "x-internal-key": String(process.env.INTERNAL_API_KEY || ""), ...(auth ? { authorization: auth } : {}) },
      timeout,
      retry: 0,
    })) as T;
  } catch (e: any) {
    const status = Number(e?.response?.status) || 0;
    const code = String(e?.data?.error || "");
    // Bilinen hata kodu aynen geçer; sunucu hatasının ayrıntısı yalnızca günlükte kalır
    if (status >= 400 && status < 500 && /^[a-z_]+$/.test(code)) throw createError({ statusCode: status, statusMessage: code });
    console.error("[api]", method, path.split("?")[0], status || String(e?.message || e).slice(0, 120));
    throw createError({ statusCode: status === 503 ? 503 : 502, statusMessage: "api_failed" });
  }
}
