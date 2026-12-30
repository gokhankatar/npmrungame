/**
 * Dış servis hatalarının ayrıntısı (sayıları apiUsage.ts tutar): hangi istek, hangi cevap, kaç kez, en son ne zaman.
 *  apierr:v1:<YYYY-MM-DD>     alan "svc|METOT adres|kod|neden" → kaç kez
 *  apierrts:v1:<YYYY-MM-DD>   aynı alan → son hata (ms); "ok|svc|METOT adres" → o istek hatadan sonra ne zaman düzeldi (ms)
 * GİZLİLİK: adresin sorgu kısmı (anahtar ve jeton orada) hiç alınmaz, yoldaki numara ve kullanıcı adları {…} olur,
 * cevabın metni saklanmaz; yalnızca Google'ın hata kodu ve dolan kotanın adı okunur.
 */
import type { ApiErrorGroup } from "~/utils/admin/apiErrors";
import { API_SERVICES, API_USAGE_TTL_SEC, type ApiService } from "./apiUsage";
import { cacheHgetall, cacheHincr, cacheHset } from "./cache";

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const COUNT = (ms: number) => `apierr:v1:${day(ms)}`;
const LAST = (ms: number) => `apierrts:v1:${day(ms)}`;
/** 15 saniyede bir kopyadan en çok bu kadar farklı hata yazılır */
const MAX_FIELDS = 100;

/** "https://api.x.com/users/123/games?key=…" → "GET api.x.com/users/{…}/games" */
export function apiCallName(url: string, method?: string) {
  const u = new URL(url);
  let hide = false;
  const path = u.pathname
    .split("/")
    .map((raw) => {
      const seg = raw.replace(/\([^)]*\)?/g, "({…})");
      const secret = hide || /\d{4,}|%|@/.test(seg) || seg.length > 48 || (seg.length >= 20 && /\d/.test(seg) && !/[-.:]/.test(seg)) || !/^[\w.:(){}…-]*$/.test(seg);
      hide = /^(users?|profiles|id|accounts?|gamertag)$/i.test(raw);
      return !seg || seg === "me" || (seg.includes("({…})") && seg.length < 40) ? seg : secret ? "{…}" : seg;
    })
    .join("/");
  return `${(method || "GET").toUpperCase()} ${u.hostname}${path}`;
}

/** Bağlantı hatasının kısa adı: timeout, ENOTFOUND, ECONNRESET… */
export function networkReason(e: unknown) {
  const err = e as { name?: string; code?: unknown; cause?: { code?: unknown; name?: string } } | null;
  if (/timeout|abort/i.test(`${err?.name} ${err?.cause?.name}`)) return "timeout";
  const code = String(err?.cause?.code || err?.code || "");
  return /TIMEOUT/.test(code) ? "timeout" : /^[A-Z_]{3,40}$/.test(code) ? code : "network";
}

/** Google cevabından yalnızca bilinen kod alanları (RESOURCE_EXHAUSTED, quotaExceeded, GenerateRequestsPerDay…) */
export async function googleReason(res: Response) {
  const text = (await res.text()).slice(0, 20_000);
  const pick = (k: string) => text.match(new RegExp(`"${k}"\\s*:\\s*"([\\w-]{2,90})"`))?.[1];
  return [...new Set([pick("status") || pick("code"), pick("reason"), pick("quotaId")].filter(Boolean))].join(" ");
}

let counts = new Map<string, number>();
let times = new Map<string, number>();
const broken = new Set<string>();

export function noteApiError(svc: ApiService, call: string, code: string, reason = "") {
  const field = [svc, call, code, reason].map((s) => s.replaceAll("|", " ")).join("|");
  if (!counts.has(field) && counts.size >= MAX_FIELDS) return;
  counts.set(field, (counts.get(field) || 0) + 1);
  times.set(field, Date.now());
  if (broken.size < 500) broken.add(`${svc}|${call}`);
}
/** Daha önce hata veren istek bu kez çalıştı */
export function noteApiOk(svc: ApiService, url: string, method?: string) {
  if (!broken.size) return;
  const id = `${svc}|${apiCallName(url, method)}`;
  if (broken.delete(id)) times.set(`ok|${id}`, Date.now());
}

export async function flushApiErrors() {
  if (!counts.size && !times.size) return;
  const [c, t] = [[...counts], [...times]];
  counts = new Map();
  times = new Map();
  const now = Date.now();
  if (c.length) await cacheHincr(COUNT(now), c, API_USAGE_TTL_SEC);
  await cacheHset(LAST(now), t, API_USAGE_TTL_SEC);
}

/** Son n günün hataları, aynı hata tek satırda; en yenisi önce */
export async function apiErrorGroups(n = 7): Promise<ApiErrorGroup[]> {
  const now = Date.now();
  const days = await Promise.all(
    Array.from({ length: n }, (_, i) => now - i * 86_400_000).map(async (ms) => ({ today: ms === now, counts: await cacheHgetall(COUNT(ms)), last: await cacheHgetall(LAST(ms)) }))
  );
  const out = new Map<string, ApiErrorGroup>();
  const fixed = new Map<string, number>();
  for (const d of days) {
    for (const [k, v] of Object.entries(d.last)) if (k.startsWith("ok|")) fixed.set(k.slice(3), Math.max(fixed.get(k.slice(3)) || 0, Number(v) || 0));
    for (const [k, v] of Object.entries(d.counts)) {
      const [svc = "", call = "", code = "", reason = ""] = k.split("|");
      if (!API_SERVICES.includes(svc as ApiService)) continue;
      const g = out.get(k) || { svc, call, code, reason, today: 0, week: 0, lastMs: 0, fixedMs: null };
      g.week += Number(v) || 0;
      if (d.today) g.today += Number(v) || 0;
      g.lastMs = Math.max(g.lastMs, Number(d.last[k]) || 0);
      out.set(k, g);
    }
  }
  for (const g of out.values()) {
    const f = fixed.get(`${g.svc}|${g.call}`) || 0;
    g.fixedMs = f >= g.lastMs ? f : null;
  }
  return [...out.values()].sort((a, b) => b.lastMs - a.lastMs);
}
