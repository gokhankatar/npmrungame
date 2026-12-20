import { ProviderError, type ReadTransport } from "./types";

/** Test / companion için: işlem adı → sabit yanıt (ağ yok). */
export class FixtureTransport implements ReadTransport {
  calls: Array<{ op: string; args: Record<string, unknown> }> = [];
  constructor(
    private handlers: Record<string, (args: Record<string, unknown>) => unknown | Promise<unknown>>
  ) {}
  async read<T>(operation: string, args: Record<string, unknown>): Promise<T> {
    this.calls.push({ op: operation, args });
    const h = this.handlers[operation];
    if (!h) throw new ProviderError("bad_response", `fixture yok: ${operation}`, { retryable: false });
    return (await h(args)) as T;
  }
}

export interface RetryOptions {
  retries?: number;
  baseMs?: number;
  maxMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

/**
 * Sınırlı geri çekilme + jitter. YALNIZCA retryable hatalarda tekrar dener;
 * 401/403/challenge asla tekrarlanmaz.
 */
export async function withRetry<T>(fn: () => Promise<T>, o: RetryOptions = {}): Promise<T> {
  const retries = o.retries ?? 3;
  const base = o.baseMs ?? 500;
  const max = o.maxMs ?? 8000;
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const rnd = o.random ?? Math.random;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (e: any) {
      const retryable = e instanceof ProviderError ? e.retryable : false;
      if (!retryable || attempt >= retries) throw e;
      const wait = Math.min(max, base * 2 ** attempt) * (0.5 + rnd() * 0.5);
      await sleep(wait);
      attempt++;
    }
  }
}

/** HTTP yanıtını ProviderError'a sınıflar. 200/500 olsa bile challenge HTML'ini yakalar. */
export function classifyResponse(status: number, contentType: string, bodyText: string): ProviderError | null {
  const ct = (contentType || "").toLowerCase();
  const looksHtml = ct.includes("text/html") || /^\s*<(!doctype|html)/i.test(bodyText.slice(0, 200));
  if (looksHtml && /hcaptcha|captcha|cloudflare|challenge/i.test(bodyText.slice(0, 20000))) {
    return new ProviderError("challenge", "güvenlik doğrulaması (challenge) döndü", { retryable: false, status });
  }
  if (status === 401) return new ProviderError("reauth_required", "kimlik doğrulama reddedildi", { retryable: false, status });
  if (status === 403) return new ProviderError("permission_required", "erişim izni yok", { retryable: false, status });
  if (status === 429) return new ProviderError("rate_limited", "istek sınırı", { retryable: true, status });
  if (status >= 500) return new ProviderError("unavailable", `sağlayıcı hatası ${status}`, { retryable: true, status });
  if (status < 200 || status >= 300) return new ProviderError("bad_response", `beklenmeyen durum ${status}`, { retryable: false, status });
  if (!ct.includes("json")) return new ProviderError("bad_response", "JSON olmayan yanıt", { retryable: false, status });
  return null;
}

export interface HttpRoute {
  method: "GET" | "POST";
  url: string;
  body?: unknown;
  /** Yanıt dönüşümü (ör. GraphQL errors ayıklama) */
  parse?: (json: any) => unknown;
}

export interface HttpTransportOptions {
  /** Özellik bayrağı. Kapalıysa HİÇ ağ çağrısı yapılmaz. */
  enabled: boolean;
  routes: Record<string, (args: Record<string, unknown>) => HttpRoute>;
  /** Yetkili bir kaynaktan (ör. onaylı OAuth istemcisi) taze Authorization değeri döndürür. */
  getAuthorization: (() => Promise<string>) | null;
  allowedHosts: string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
  retry?: RetryOptions;
}

/**
 * Yetkili HTTP taşıma. Üçüncü taraf uygulama kimliği/sırrı İÇERMEZ;
 * Authorization dışarıdan (onaylı kaynak) sağlanır. Yoksa permission_required.
 * Sadece okuma: GET veya sorgu (query) POST. Mutasyon yok.
 */
export class HttpReadTransport implements ReadTransport {
  constructor(private o: HttpTransportOptions) {}

  async read<T>(operation: string, args: Record<string, unknown>): Promise<T> {
    if (!this.o.enabled) {
      throw new ProviderError("permission_required", "doğrudan sağlayıcı erişimi kapalı (özellik bayrağı)", { retryable: false });
    }
    if (!this.o.getAuthorization) {
      throw new ProviderError("permission_required", "yetkili bir istemci/kimlik kaynağı yapılandırılmadı", { retryable: false });
    }
    const make = this.o.routes[operation];
    if (!make) throw new ProviderError("bad_response", `bilinmeyen işlem: ${operation}`, { retryable: false });
    const route = make(args);
    const url = new URL(route.url);
    if (url.protocol !== "https:" || !this.o.allowedHosts.includes(url.hostname)) {
      throw new ProviderError("bad_response", "izin verilmeyen hedef", { retryable: false });
    }
    if (route.body && JSON.stringify(route.body).includes("mutation")) {
      throw new ProviderError("bad_response", "mutasyon yasak", { retryable: false });
    }

    const f = this.o.fetchImpl ?? fetch;
    const maxBytes = this.o.maxBytes ?? 8_000_000;
    return withRetry(async () => {
      const authorization = await this.o.getAuthorization!();
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.o.timeoutMs ?? 20_000);
      let res: Response;
      try {
        res = await f(url.toString(), {
          method: route.method,
          headers: {
            Authorization: authorization,
            Accept: "application/json",
            ...(route.body ? { "Content-Type": "application/json" } : {}),
          },
          body: route.body ? JSON.stringify(route.body) : undefined,
          signal: ctrl.signal,
        });
      } catch (e: any) {
        throw new ProviderError("unavailable", e?.name === "AbortError" ? "zaman aşımı" : "ağ hatası", { retryable: true });
      } finally {
        clearTimeout(timer);
      }
      const text = await res.text();
      if (text.length > maxBytes) throw new ProviderError("bad_response", "yanıt çok büyük", { retryable: false });
      const err = classifyResponse(res.status, res.headers.get("content-type") || "", text);
      if (err) throw err;
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        throw new ProviderError("bad_response", "JSON çözümlenemedi", { retryable: false });
      }
      if (Array.isArray(json?.errors) && json.errors.length && !json.data) {
        throw new ProviderError("bad_response", "GraphQL hatası", { retryable: false });
      }
      return (route.parse ? route.parse(json) : json) as T;
    }, this.o.retry);
  }
}

// ----------------------------------------------------------------- yol tanımları

export const EPIC_HOSTS = [
  "library-service.live.use1a.on.epicgames.com",
  "catalog-public-service-prod06.ol.epicgames.com",
  "launcher.store.epicgames.com",
];

/** Gözlemlenen (resmi olmayan) Epic rotaları. Doğrulanmadan canlıya bağlanmaz. */
export const epicRoutes: HttpTransportOptions["routes"] = {
  "epic.library": (a) => ({
    method: "GET",
    url:
      "https://library-service.live.use1a.on.epicgames.com/library/api/public/items?includeMetadata=true&platform=Windows" +
      (a.cursor ? `&cursor=${encodeURIComponent(String(a.cursor))}` : ""),
  }),
  "epic.playtime": (a) => ({
    method: "GET",
    url: `https://library-service.live.use1a.on.epicgames.com/library/api/public/playtime/account/${encodeURIComponent(String(a.accountId))}/all`,
  }),
  "epic.catalog": (a) => ({
    method: "GET",
    url:
      `https://catalog-public-service-prod06.ol.epicgames.com/catalog/api/shared/namespace/${encodeURIComponent(String(a.namespace))}/bulk/items` +
      `?${(a.ids as string[]).map((i) => `id=${encodeURIComponent(i)}`).join("&")}&country=US&locale=en-US&includeMainGameDetails=true`,
  }),
};

export const NINTENDO_HOSTS = ["app-api.znej.nintendo.com"];

export const nintendoRoutes: HttpTransportOptions["routes"] = {
  "nintendo.playHistories": () => ({
    method: "GET",
    url: "https://app-api.znej.nintendo.com/api/v2.0/users/me/play_histories",
  }),
};
