/**
 * Paylaşılan response cache.
 * - REDIS_URL yoksa: process-içi memory (dev)
 * - REDIS_URL varsa: ioredis. Bellek yalnızca Redis'e ulaşılamadığında kullanılır:
 *   sitenin birden çok kopyası var, kopyanın belleği silinen veriyi eski haliyle gösterirdi.
 */

type MemoryRow = { value: string; exp: number };

const memory = new Map<string, MemoryRow>();

type RedisLike = {
  get: (key: string) => Promise<string | null>;
  set: (
    key: string,
    value: string,
    ...args: Array<string | number>
  ) => Promise<unknown>;
  del: (...keys: string[]) => Promise<number>;
  scan: (
    cursor: string,
    ...args: Array<string | number>
  ) => Promise<[string, string[]]>;
  on: (ev: string, fn: (err: Error) => void) => void;
  hincrby: (key: string, field: string, by: number) => Promise<number>;
  hset: (key: string, fields: Record<string, string | number>) => Promise<number>;
  hgetall: (key: string) => Promise<Record<string, string>>;
  expire: (key: string, sec: number) => Promise<number>;
};

let redisClient: RedisLike | null | undefined;
let redisInitFailed = false;
let redisFailStreak = 0;
/** Kopunca bu kadar sonra yeniden denenir (uzun yaşayan sunucuda önbellek kalıcı kapanmasın) */
const REDIS_RETRY_MS = 30_000;
let redisRetryAt = 0;

function disableRedis(reason: unknown) {
  if (redisInitFailed) return;
  redisInitFailed = true;
  redisRetryAt = Date.now() + REDIS_RETRY_MS;
  const msg =
    reason instanceof Error ? reason.message : String(reason || "unknown");
  console.warn("[cache] redis disabled → memory only:", msg);
  const client = redisClient as { disconnect?: () => void } | null | undefined;
  redisClient = null;
  try {
    client?.disconnect?.();
  } catch {
    /* ignore */
  }
}

async function getRedis(): Promise<RedisLike | null> {
  if (redisInitFailed) {
    if (Date.now() < redisRetryAt) return null;
    redisInitFailed = false;
    redisClient = undefined;
    redisFailStreak = 0;
  }
  if (redisClient !== undefined) return redisClient;

  const url = String(process.env.REDIS_URL || "").trim();
  if (!url) {
    redisClient = null;
    return null;
  }

  try {
    const mod = await import("ioredis");
    const Redis = mod.default;
    const client = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 5_000,
      retryStrategy(times: number) {
        if (times > 2) return null;
        return Math.min(times * 200, 800);
      },
      lazyConnect: true,
    });
    client.on("error", (err: Error) => {
      console.warn("[cache] redis error", err?.message || err);
    });
    client.on("end", () => {
      if (!redisInitFailed) disableRedis("connection ended");
    });
    await client.connect();
    redisClient = client as unknown as RedisLike;
    redisFailStreak = 0;
    return redisClient;
  } catch (e) {
    disableRedis(e);
    return null;
  }
}

function memGet(key: string): string | null {
  const row = memory.get(key);
  if (!row) return null;
  if (row.exp > 0 && Date.now() > row.exp) {
    memory.delete(key);
    return null;
  }
  return row.value;
}

function memSet(key: string, value: string, ttlSec: number) {
  memory.set(key, {
    value,
    exp: ttlSec > 0 ? Date.now() + ttlSec * 1000 : 0,
  });
}

function memDel(key: string) {
  memory.delete(key);
}

export async function cacheGet<T = unknown>(key: string): Promise<T | null> {
  const redis = await getRedis();
  if (redis) {
    try {
      const raw = await redis.get(key);
      redisFailStreak = 0;
      memDel(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch (e) {
      redisFailStreak += 1;
      console.warn("[cache] get failed", key, e);
      if (redisFailStreak >= 2) disableRedis(e);
    }
  }

  const raw = memGet(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function cacheSet(
  key: string,
  value: unknown,
  ttlSec: number
): Promise<void> {
  const raw = JSON.stringify(value);

  const redis = await getRedis();
  if (!redis) {
    memSet(key, raw, ttlSec);
    return;
  }
  try {
    if (ttlSec > 0) await redis.set(key, raw, "EX", ttlSec);
    else await redis.set(key, raw);
    redisFailStreak = 0;
    memDel(key);
  } catch (e) {
    memSet(key, raw, ttlSec);
    redisFailStreak += 1;
    console.warn("[cache] set failed", key, e);
    if (redisFailStreak >= 2) disableRedis(e);
  }
}

/** Anahtar yoksa yazar ve true döner (atomik; kısa süreli kilit için) */
export async function cacheSetNx(key: string, ttlSec: number): Promise<boolean> {
  const redis = await getRedis();
  if (redis) {
    try {
      return (await redis.set(key, "1", "EX", ttlSec, "NX")) === "OK";
    } catch (e) {
      console.warn("[cache] setnx failed", key, e);
    }
  }
  if (memGet(key)) return false;
  memSet(key, "1", ttlSec);
  return true;
}

/** Sayaç hash'ine ekler (Redis yoksa sessizce atlar; sayaç işi durdurmaz) */
export async function cacheHincr(key: string, pairs: [string, number][], ttlSec: number): Promise<void> {
  const redis = await getRedis();
  if (!redis) return;
  try {
    await Promise.all(pairs.map(([f, v]) => redis.hincrby(key, f, v)));
    await redis.expire(key, ttlSec);
  } catch (e) {
    console.warn("[cache] hincr failed", key, e);
  }
}

/** Hash alanlarını yazar (Redis yoksa sessizce atlar) */
export async function cacheHset(key: string, pairs: [string, string | number][], ttlSec: number): Promise<void> {
  const redis = await getRedis();
  if (!redis || !pairs.length) return;
  try {
    await redis.hset(key, Object.fromEntries(pairs));
    await redis.expire(key, ttlSec);
  } catch (e) {
    console.warn("[cache] hset failed", key, e);
  }
}

export async function cacheHgetall(key: string): Promise<Record<string, string>> {
  const redis = await getRedis();
  if (!redis) return {};
  try {
    return (await redis.hgetall(key)) || {};
  } catch {
    return {};
  }
}

export async function cacheDel(key: string): Promise<void> {
  memDel(key);
  const redis = await getRedis();
  if (!redis) return;
  try {
    await redis.del(key);
  } catch (e) {
    console.warn("[cache] del failed", key, e);
  }
}

export async function cacheDelPrefix(prefix: string): Promise<void> {
  for (const key of [...memory.keys()]) {
    if (key.startsWith(prefix)) memory.delete(key);
  }
  const redis = await getRedis();
  if (!redis) return;
  try {
    let cursor = "0";
    do {
      const [next, keys] = await redis.scan(
        cursor,
        "MATCH",
        `${prefix}*`,
        "COUNT",
        100
      );
      cursor = next;
      if (keys.length) await redis.del(...keys);
    } while (cursor !== "0");
  } catch (e) {
    console.warn("[cache] delPrefix failed", prefix, e);
  }
}

/** Hit varsa döner; yoksa fn çalıştırıp TTL ile yazar. fresh=true → bypass */
export async function cached<T>(
  key: string,
  ttlSec: number,
  fn: () => Promise<T>,
  opts?: { fresh?: boolean }
): Promise<{ data: T; cache: "hit" | "miss" | "bypass" }> {
  if (!opts?.fresh) {
    const hit = await cacheGet<T>(key);
    if (hit != null) return { data: hit, cache: "hit" };
  }
  const data = await fn();
  await cacheSet(key, data, ttlSec);
  return { data, cache: opts?.fresh ? "bypass" : "miss" };
}

export function wantsFresh(query: Record<string, unknown> | undefined) {
  const v = query?.fresh ?? query?.refresh;
  return v === "1" || v === "true" || v === true;
}

export function cacheSubjectHash(raw: string) {
  // Senkron kısa parmak izi — token’ı key’e yazmadan
  let h = 2166136261;
  const s = String(raw || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

/** PSN cache subject: onlineId tercih; yoksa refresh/access parmak izi */
export function psnCacheSubject(opts: {
  onlineId?: string | null;
  accountId?: string | null;
  refreshToken?: string | null;
  accessToken?: string | null;
}) {
  const online = String(opts.onlineId || "").trim();
  if (online) return `id:${online.toLowerCase()}`;
  const account = String(opts.accountId || "").trim();
  if (account) return `acc:${account}`;
  const refresh = String(opts.refreshToken || "").trim();
  if (refresh) return `rt:${cacheSubjectHash(refresh)}`;
  const access = String(opts.accessToken || "").trim();
  if (access) return `at:${cacheSubjectHash(access)}`;
  return "anon";
}

export const cacheKeys = {
  steamSummary: (steamId: string) => `steam:summary:${steamId}`,
  steamRecent: (steamId: string) => `steam:recent:${steamId}`,
  steamOwned: (steamId: string) => `steam:owned:${steamId}`,
  steamWishlist: (steamId: string) => `steam:wishlist:${steamId}`,
  steamFriends: (steamId: string, appId?: string) =>
    `steam:friends:${steamId}:${appId || "all"}`,
  steamCompletedSuggest: (steamId: string) =>
    `steam:completed-suggest:${steamId}`,
  psnTitles: (subject: string, lang: string, limit: number, offset: number) =>
    `psn:titles:${subject}:${lang}:${limit}:${offset}`,
  psnPlayed: (subject: string, lang: string, limit: number, offset: number) =>
    `psn:played:${subject}:${lang}:${limit}:${offset}`,
  psnPresence: (subject: string) => `psn:presence:${subject}`,
  psnTitleTrophies: (
    subject: string,
    npCommunicationId: string,
    lang: string
  ) => `psn:trophies:${subject}:${npCommunicationId}:${lang}`,
  psnWishlist: (subject: string, lang: string) =>
    `psn:wishlist:${subject}:${lang}`,
  psnCompletedSuggest: (subject: string, lang: string) =>
    `psn:completed-suggest:${subject}:${lang}`,
  xboxAchievements: (xuid: string, titleId: string) =>
    `xbox:achievements:${xuid}:${titleId}`,
  xboxPresence: (xuid: string) => `xbox:presence:${xuid}`,
  /** Keşfet home snapshot — kısa TTL, cron invalidate */
  discoverHome: () => `discover:home:v1`,
  fxUsdTry: () => `fx:usd-try`,
  steamEstimateByNames: (cc: string, fingerprint: string) =>
    `steam:estimate-names:${cc}:${fingerprint}`,
  steamStorePrices: (cc: string, fingerprint: string) =>
    `steam:store-prices:${cc}:${fingerprint}`,
};
