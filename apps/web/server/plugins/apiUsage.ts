/**
 * Dış servis sayacı: sunucudan çıkan her fetch isteğini servisine göre sayar (Steam, PSN, Xbox, IGDB…).
 * Sayılar bellekte biriktirilir, 15 sn'de bir Redis'e eklenir: apiuse:v1:<YYYY-MM-DD> (UTC gün) hash'i,
 * alanlar "<servis>", "<servis>:429" (istek sınırı), "<servis>:err" (5xx / ağ hatası). 3 web kopyası aynı hash'e yazar.
 * Hata olunca ayrıntısı da yazılır (apiErrors.ts): hangi istek, hangi cevap.
 * Sunucu durumu sayfası ve alarm buradan okur. psn-api gibi kütüphaneler de global fetch'i kullandığı için sayılır.
 */
import { apiCallName, flushApiErrors, googleReason, networkReason, noteApiError, noteApiOk } from "../utils/infra/apiErrors";
import { apiServiceOf, API_USAGE_KEY, API_USAGE_TTL_SEC, youtubeApiUnits, type ApiService } from "../utils/infra/apiUsage";
import { cacheHincr } from "../utils/infra/cache";

const FLUSH_MS = 15_000;

export default defineNitroPlugin(() => {
  const g = globalThis as typeof globalThis & { __apiUsagePatched?: boolean };
  if (g.__apiUsagePatched || typeof g.fetch !== "function") return;
  g.__apiUsagePatched = true;

  let buf = new Map<string, number>();
  const bump = (field: string, n = 1) => buf.set(field, (buf.get(field) || 0) + n);

  /** Google hangi kotanın dolduğunu gövdede söyler; kopyası okunur, asıl cevap beklemez */
  const detail = (svc: ApiService, url: string, method: string | undefined, res: Response) => {
    const call = apiCallName(url, method);
    const code = String(res.status);
    if (svc !== "gemini" && svc !== "youtube") return noteApiError(svc, call, code);
    googleReason(res.clone()).then(
      (reason) => noteApiError(svc, call, code, reason),
      () => noteApiError(svc, call, code)
    );
  };

  const orig = g.fetch.bind(g);
  g.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    let svc: ApiService | null = null;
    let url = "";
    try {
      url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
      svc = apiServiceOf(url);
    } catch {
      svc = null;
    }
    if (!svc) return orig(input, init);
    // YouTube: çağrı değil kota BİRİMİ say (search 100, yazma 50, altyazı indirme 200…). Diğerleri: +1.
    const method = init?.method || (input instanceof Request ? input.method : undefined);
    bump(svc, svc === "youtube" ? youtubeApiUnits(url, method) : 1);
    try {
      const res = await orig(input, init);
      if (res.status === 429) bump(`${svc}:429`);
      else if (res.status >= 500) bump(`${svc}:err`);
      if (res.status === 429 || res.status >= 500) detail(svc, url, method, res);
      else noteApiOk(svc, url, method);
      return res;
    } catch (e) {
      bump(`${svc}:err`);
      noteApiError(svc, apiCallName(url, method), "net", networkReason(e));
      throw e;
    }
  }) as typeof fetch;

  const flush = () => {
    void flushApiErrors();
    if (!buf.size) return;
    const pairs = [...buf.entries()];
    buf = new Map();
    void cacheHincr(API_USAGE_KEY(new Date()), pairs, API_USAGE_TTL_SEC);
  };
  const t = setInterval(flush, FLUSH_MS);
  (t as { unref?: () => void }).unref?.();
});
