/**
 * Gemini kullanım sayacı: api ve site her çağrıyı Redis'te günlük bir hash'e yazar.
 *
 * Google kalan kotayı API'den vermiyor; burada kendi saydığımız çağrı, jeton ve hata (429 = kota doldu) var.
 * Ücretsiz katmanın günlük sınırı Pasifik saatiyle gece yarısı sıfırlanır, gün anahtarı da ona göre.
 * api ile site ayrı Redis veritabanı kullanır: ikisi de kendi hash'ini tutar, panel ikisini toplar.
 */

export const AI_USAGE_PREFIX = "ai:usage:v1:";
export const AI_USAGE_LAST = "ai:usage:v1:last";
/** Gün anahtarları bu kadar saklanır */
export const AI_USAGE_KEEP_DAYS = 40;

/** Çağrıyı yapan iş */
export type AiKind = "guide" | "video" | "quiz" | "scene" | "translate" | "finale" | "other";

export type AiUsageEvent = {
  model: string;
  kind: AiKind;
  ok: boolean;
  /** Hata kodu: "429", "503", "timeout"… */
  code?: string;
  inTok?: number;
  outTok?: number;
  thinkTok?: number;
};

export type AiLastError = { code: string; model: string; kind: AiKind; atMs: number };

export type AiUsageDay = {
  day: string;
  calls: number;
  ok: number;
  inTok: number;
  outTok: number;
  thinkTok: number;
  errors: Record<string, number>;
  models: Record<string, { calls: number; ok: number; tokens: number }>;
  kinds: Record<string, number>;
  /** Pasifik saatine göre 0–23 saat başına çağrı */
  hours: number[];
};

const pacific = (ms: number) => {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
  const v = (t: string) => p.find((x) => x.type === t)?.value || "00";
  return { day: `${v("year")}-${v("month")}-${v("day")}`, hour: Number(v("hour")) % 24 };
};

/** Kotanın sayıldığı gün (Pasifik saati) */
export const aiDay = (ms = Date.now()) => pacific(ms).day;
export const aiUsageKey = (day: string) => `${AI_USAGE_PREFIX}${day}`;

/** Bugünden geriye gün anahtarları */
export function aiDays(n: number, now = Date.now()): string[] {
  const out: string[] = [];
  for (let i = 0; out.length < n && i < n * 2; i++) {
    const d = aiDay(now - i * 86_400_000);
    if (!out.includes(d)) out.push(d);
  }
  return out;
}

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : 0);
const clean = (s: string) => s.replace(/[^\w.-]/g, "").slice(0, 48) || "unknown";

/** Hash alanlarına eklenecek sayılar */
export function aiUsageIncrements(e: AiUsageEvent, ms = Date.now()): [string, number][] {
  const m = clean(e.model);
  const tok = n(e.inTok) + n(e.outTok) + n(e.thinkTok);
  const out: [string, number][] = [
    ["calls", 1],
    [`m:${m}:calls`, 1],
    [`k:${clean(e.kind)}`, 1],
    [`h:${pacific(ms).hour}`, 1],
  ];
  if (e.ok) out.push(["ok", 1], [`m:${m}:ok`, 1]);
  else out.push([`e:${clean(e.code || "unknown")}`, 1]);
  if (n(e.inTok)) out.push(["in", n(e.inTok)]);
  if (n(e.outTok)) out.push(["out", n(e.outTok)]);
  if (n(e.thinkTok)) out.push(["think", n(e.thinkTok)]);
  if (tok) out.push([`m:${m}:tok`, tok]);
  return out;
}

/** HGETALL çıktısını okunur hale getirir; birden çok kaynağı (api + site) toplar */
export function parseAiUsage(day: string, ...hashes: (Record<string, string> | null | undefined)[]): AiUsageDay {
  const d: AiUsageDay = { day, calls: 0, ok: 0, inTok: 0, outTok: 0, thinkTok: 0, errors: {}, models: {}, kinds: {}, hours: Array(24).fill(0) };
  for (const h of hashes) {
    for (const [k, raw] of Object.entries(h || {})) {
      const v = n(raw);
      if (k === "calls") d.calls += v;
      else if (k === "ok") d.ok += v;
      else if (k === "in") d.inTok += v;
      else if (k === "out") d.outTok += v;
      else if (k === "think") d.thinkTok += v;
      else if (k.startsWith("e:")) d.errors[k.slice(2)] = (d.errors[k.slice(2)] || 0) + v;
      else if (k.startsWith("k:")) d.kinds[k.slice(2)] = (d.kinds[k.slice(2)] || 0) + v;
      else if (k.startsWith("h:")) {
        const hr = Number(k.slice(2));
        if (hr >= 0 && hr < 24) d.hours[hr]! += v;
      } else if (k.startsWith("m:")) {
        const i = k.lastIndexOf(":");
        const model = k.slice(2, i);
        const f = k.slice(i + 1);
        const row = (d.models[model] ||= { calls: 0, ok: 0, tokens: 0 });
        if (f === "calls") row.calls += v;
        else if (f === "ok") row.ok += v;
        else if (f === "tok") row.tokens += v;
      }
    }
  }
  return d;
}
