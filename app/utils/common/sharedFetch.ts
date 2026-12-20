/**
 * Panel bileşenleri aynı veriyi (PSN oynananlar, Xbox başlıkları, Steam
 * özeti, kur…) birbirinden habersiz çekiyordu; panel ana sayfasında aynı
 * istek 3–5 kez gidiyordu. sharedFetch aynı yöntem + URL + query + body
 * için tek istek atar, sonucu kısa süre paylaşır.
 *
 * - Her çağırana sonucun kendi kopyası verilir (biri diziyi sıralarsa
 *   diğeri etkilenmez).
 * - Hata saklanmaz; bir sonraki çağrı yeniden dener.
 * - `force: true` paylaşımı atlar ve taze sonucu paylaşıma koyar
 *   ("Yenile" butonları için).
 */

type SharedFetchOpts = {
  method?: "GET" | "POST";
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  headers?: Record<string, string>;
};

type Entry = { at: number; p: Promise<unknown> };

const DEFAULT_TTL_MS = 15_000;
const MAX_ENTRIES = 64;
const store = new Map<string, Entry>();

function keyOf(url: string, o: SharedFetchOpts) {
  return JSON.stringify([
    o.method || "GET",
    url,
    o.query ?? null,
    o.body ?? null,
    o.headers ?? null,
  ]);
}

function clone<T>(v: T): T {
  if (v == null || typeof v !== "object") return v;
  try {
    return structuredClone(v);
  } catch {
    return JSON.parse(JSON.stringify(v)) as T;
  }
}

export function sharedFetch<T>(
  url: string,
  opts: SharedFetchOpts = {},
  cfg: { ttlMs?: number; force?: boolean } = {}
): Promise<T> {
  if (import.meta.server) return $fetch<T>(url, opts as never);

  const ttl = cfg.ttlMs ?? DEFAULT_TTL_MS;
  const key = keyOf(url, opts);
  const now = Date.now();
  const hit = store.get(key);
  if (!cfg.force && hit && now - hit.at < ttl) {
    return hit.p.then((v) => clone(v as T));
  }

  const p: Promise<unknown> = $fetch<T>(url, opts as never).catch((e) => {
    if (store.get(key)?.p === p) store.delete(key);
    throw e;
  });
  store.set(key, { at: now, p });

  if (store.size > MAX_ENTRIES) {
    for (const [k, v] of store) {
      if (now - v.at >= ttl || store.size > MAX_ENTRIES) store.delete(k);
      if (store.size <= MAX_ENTRIES) break;
    }
  }
  return p.then((v) => clone(v as T));
}

/** Bağla/kes gibi işlemlerden sonra ilgili paylaşımları düşür */
export function invalidateSharedFetch(urlPrefix: string) {
  for (const k of store.keys()) {
    if ((JSON.parse(k) as [string, string])[1].startsWith(urlPrefix)) {
      store.delete(k);
    }
  }
}
