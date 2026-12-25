/**
 * Dış servis sayacının ortak parçaları: hangi adres hangi servis, Redis anahtarı ve bilinen sınırlar.
 * Sayaç: server/plugins/apiUsage.ts. Okuyan: /api/admin/server-status, sunucu alarmı.
 */
import { cacheHgetall } from "./cache";

export const API_USAGE_KEY = (d: Date) => `apiuse:v1:${d.toISOString().slice(0, 10)}`;
export const API_USAGE_TTL_SEC = 9 * 86_400;

export type ApiService = "steam" | "psn" | "xbox" | "igdb" | "itad" | "youtube" | "gemini";

const RULES: [RegExp, ApiService][] = [
  [/(^|\.)steampowered\.com$|(^|\.)steamcommunity\.com$/, "steam"],
  [/(^|\.)playstation\.com$|(^|\.)playstation\.net$|^ca\.account\.sony\.com$/, "psn"],
  [/(^|\.)xboxlive\.com$|^login\.live\.com$/, "xbox"],
  [/^api\.igdb\.com$|^id\.twitch\.tv$/, "igdb"],
  [/(^|\.)isthereanydeal\.com$/, "itad"],
  [/^generativelanguage\.googleapis\.com$/, "gemini"],
];

export function apiServiceOf(url: string): ApiService | null {
  if (!/^https?:\/\//i.test(url)) return null;
  const u = new URL(url);
  const host = u.hostname.toLowerCase();
  if (host === "www.googleapis.com" || host === "youtube.googleapis.com") return u.pathname.startsWith("/youtube") ? "youtube" : null;
  for (const [re, svc] of RULES) if (re.test(host)) return svc;
  return null;
}

/**
 * Bilinen günlük sınır (yoksa null). Steam Web API anahtar başına günde 100.000 çağrı;
 * YouTube Data API günde 10.000 birim (çağrı başına 1–100 birim, burada çağrı sayılır).
 * PSN / Xbox resmî olmayan uçlar: sınır açıklanmıyor, 429 izlenir. IGDB saniyede 4 istek, günlük sınır yok.
 */
export const API_DAILY_LIMIT: Partial<Record<ApiService, number>> = { steam: 100_000, youtube: 10_000 };
export const API_SERVICES: ApiService[] = ["steam", "psn", "xbox", "igdb", "itad", "youtube", "gemini"];

export type ApiUsageDay = { date: string; calls: Record<string, number>; limited: Record<string, number>; errors: Record<string, number> };

/** Son n gün (bugün dahil, en eski önce) */
export async function apiUsageDays(n = 7): Promise<ApiUsageDay[]> {
  const days: ApiUsageDay[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86_400_000);
    const raw = await cacheHgetall(API_USAGE_KEY(d)).catch(() => ({}) as Record<string, string>);
    const day: ApiUsageDay = { date: d.toISOString().slice(0, 10), calls: {}, limited: {}, errors: {} };
    for (const [k, v] of Object.entries(raw)) {
      const [svc, kind] = k.split(":");
      const n = Number(v) || 0;
      if (!svc) continue;
      if (kind === "429") day.limited[svc] = n;
      else if (kind === "err") day.errors[svc] = n;
      else day.calls[svc] = n;
    }
    days.push(day);
  }
  return days;
}
