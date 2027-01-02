/**
 * Oyun bitirme süreleri (IGDB game_time_to_beats) — merkezi, kalıcı ve önbellekli.
 *
 * Üç katman, sırayla: Redis (hızlı) → Firestore (kalıcı) → IGDB (yalnızca ikisinde de yoksa).
 * - Bir oyunun verisi IGDB'den bir kez çekilir, Firestore'a yazılır ve herkes aynı kaydı kullanır.
 * - Yeterince oyuncuya dayanan süreler (STABLE_COUNT+) kalıcıdır, IGDB'ye bir daha sorulmaz.
 *   Az örnekli ya da hiç süresi olmayan (çoğunlukla yeni) oyunlar ayda bir yeniden sorulur:
 *   IGDB'de bu oyunların ortalaması yeni bildirimlerle oluşur.
 * - Port / özel sürüm (ör. Bayonetta 2 Switch) kendi kaydında az veri tutar: ana oyunun (parent_game,
 *   version_parent) süresi de okunur, en çok oyuncuya dayanan kullanılır.
 * - Steam oyunları IGDB'ye Steam kimliğiyle (external_games) birebir eşlenir; ada göre tahmin yapılmaz.
 *   Bulunan eşleşme kalıcıdır; bulunamayan ayda bir yeniden denenir.
 * - IGDB sınırı: saniyede 4 istek, en fazla 8 açık istek → tüm çağrılar tek sırada, aralarında 260 ms.
 * - IGDB'ye ya da Firestore'a ulaşılamazsa hata yükseltilmez: bilinen veri döner, kalanı "bilinmiyor".
 *
 * Firestore koleksiyonları (yalnızca sunucu yazar/okur, istemci kurallarında açık değildir):
 *   igdb_ttb/{igdbId}         { v, igdbId, name, ttb, ttbFrom, modes, genres, fetchedAt }
 *   igdb_steam_map/{appId}    { igdbId (0: eşleşme yok), fetchedAt }
 */
import { cleanTtb, normName as normNameLocal, TTB_MIN_SAMPLES, type GameKind, type TtbTimes } from "~/utils/games/completion";
export { normName } from "~/utils/games/completion";
import { isEndless } from "./endlessConfig";
import { cacheGet, cacheSet } from "../../infra/cache";
import { docBatchGet, docCommitChunked, type WriteOp } from "../../infra/docStore";
import { hasIgdbCredentials, igdbFetch } from "../../integrations/igdb/igdb";
import { type NameHit, pickByName } from "../../integrations/igdb/igdbNamePick";
export { pickByName } from "../../integrations/igdb/igdbNamePick";

const DAY_MS = 86_400_000;
/** Bu kadar oyuncuya dayanan ortalama artık kıpırdamaz kabul edilir */
export const STABLE_COUNT = 20;
/** Az örnekli / süresiz oyun ve bulunamayan Steam eşleşmesi: yeniden sorma aralığı */
const RECHECK_MS = 30 * DAY_MS;
/** IGDB'de hiç olmayan oyun kimliği */
const MISS_RECHECK_MS = 7 * DAY_MS;

const REDIS_TTL_SEC = 30 * 24 * 3600;
const REDIS_SHORT_TTL_SEC = 7 * 24 * 3600;
const GAP_MS = 260;
const BATCH = 200;

const steamKey = (appId: number) => `ttb:steam:v2:${appId}`;
const factsKey = (igdbId: number) => `ttb:facts:v3:${igdbId}`;
/**
 * Kayıt biçimi sürümü: değişince eski kayıtlar bir kez yeniden çekilir.
 * v3: ana hikâye süresi boş olup yan içerik süresi olan kayıtlar da saklanır; süresi olan v2 kayıtları geçerlidir.
 */
const FACTS_V = 3;
const steamDoc = (appId: number) => `igdb_steam_map/${appId}`;
const factsDoc = (igdbId: number) => `igdb_ttb/${igdbId}`;

export type GameFacts = { igdbId: number; name: string; ttb: TtbTimes | null; kind: GameKind };

/** Saklanan ham kayıt: tür (kind) okurken hesaplanır, kural değişirse eski kayıtlar da düzelir */
export type StoredFacts = {
  v: number;
  igdbId: number;
  name: string;
  ttb: TtbTimes | null;
  /** Süre başka kayıttan (ana oyun) geldiyse onun kimliği */
  ttbFrom: number | null;
  modes: number[];
  genres: number[];
  fetchedAt: number;
};
export type StoredMap = { igdbId: number; fetchedAt: number };

/* ---- IGDB sırası: aynı anda tek istek, aralarında bekleme ---- */
let queue: Promise<unknown> = Promise.resolve();
let lastAt = 0;
export function igdbQueued<T>(endpoint: string, body: string): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastAt + GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      return await igdbFetch<T>(endpoint, body, { timeout: 8_000, retry: 1 });
    } finally {
      lastAt = Date.now();
    }
  });
  queue = run.catch(() => {});
  return run;
}

const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const uniq = (a: number[]) => [...new Set(a.filter((n) => Number.isInteger(n) && n > 0))];

/* ---- Tazelik kuralları ---- */
export function factsFresh(f: StoredFacts, now = Date.now()): boolean {
  if (f.v !== FACTS_V && !(f.v === 2 && f.ttb)) return false;
  if (!f.name) return now - f.fetchedAt < MISS_RECHECK_MS; // IGDB'de yok
  if (f.ttb && f.ttb.count >= STABLE_COUNT) return true; // kalıcı
  return now - f.fetchedAt < RECHECK_MS;
}
export function mapFresh(m: StoredMap, now = Date.now()): boolean {
  return m.igdbId > 0 || now - m.fetchedAt < RECHECK_MS;
}
const factsRedisTtl = (f: StoredFacts) => (f.name && f.ttb && f.ttb.count >= STABLE_COUNT ? REDIS_TTL_SEC : REDIS_SHORT_TTL_SEC);
const mapRedisTtl = (m: StoredMap) => (m.igdbId > 0 ? REDIS_TTL_SEC : REDIS_SHORT_TTL_SEC);

/**
 * Katmanlı okuma: Redis → Firestore. Taze olmayan ya da hiç olmayan kimlikler "missing" döner.
 * Firestore'dan gelen taze kayıtlar Redis'e de yazılır.
 */
async function readLayers<T extends { fetchedAt: number }>(
  ids: number[],
  redisKey: (id: number) => string,
  docPath: (id: number) => string,
  fresh: (v: T) => boolean,
  ttl: (v: T) => number
): Promise<{ found: Map<number, T>; missing: number[] }> {
  const found = new Map<number, T>();
  const missing: number[] = [];
  await Promise.all(
    ids.map(async (id) => {
      const hit = await cacheGet<T>(redisKey(id)).catch(() => null);
      if (hit && typeof hit.fetchedAt === "number" && fresh(hit)) found.set(id, hit);
      else missing.push(id);
    })
  );
  if (!missing.length) return { found, missing };

  let docs = new Map<string, Record<string, any>>();
  try {
    docs = await docBatchGet(missing.map(docPath));
  } catch {
    return { found, missing };
  }
  const still: number[] = [];
  await Promise.all(
    missing.map(async (id) => {
      const d = docs.get(docPath(id)) as T | undefined;
      if (d && typeof d.fetchedAt === "number" && fresh(d)) {
        found.set(id, d);
        await cacheSet(redisKey(id), d, ttl(d)).catch(() => {});
      } else still.push(id);
    })
  );
  return { found, missing: still };
}

/** IGDB'den gelen kayıtları Firestore'a (kalıcı) ve Redis'e yazar; hata yükseltmez */
async function writeLayers<T>(
  rows: { id: number; value: T; ttl: number }[],
  redisKey: (id: number) => string,
  docPath: (id: number) => string
) {
  if (!rows.length) return;
  await Promise.all(rows.map((r) => cacheSet(redisKey(r.id), r.value, r.ttl).catch(() => {})));
  const ops: WriteOp[] = rows.map((r) => ({ type: "set", path: docPath(r.id), data: r.value as Record<string, unknown> }));
  await docCommitChunked(ops).catch(() => {});
}

/** Steam uygulama kimliği → IGDB oyun kimliği (yoksa haritada yer almaz) */
export async function steamToIgdb(appIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const { found, missing } = await readLayers<StoredMap>(uniq(appIds), steamKey, steamDoc, (m) => mapFresh(m), mapRedisTtl);
  for (const [app, m] of found) if (m.igdbId > 0) out.set(app, m.igdbId);
  if (!missing.length || !hasIgdbCredentials()) return out;

  for (const part of chunks(missing, BATCH)) {
    let rows: { game?: number; uid?: string }[] = [];
    try {
      rows = await igdbQueued("external_games", `fields game,uid; where external_game_source = 1 & uid = (${part.map((i) => `"${i}"`).join(",")}); limit 500;`);
    } catch {
      continue; // IGDB yoksa "eşleşme yok" yazılmaz, sonra tekrar denenir
    }
    const map = new Map<number, number>();
    for (const r of rows) {
      const app = Number(r.uid);
      if (r.game && !map.has(app)) map.set(app, r.game);
    }
    const now = Date.now();
    const writes = part.map((id) => {
      const value: StoredMap = { igdbId: map.get(id) || 0, fetchedAt: now };
      if (value.igdbId) out.set(id, value.igdbId);
      return { id, value, ttl: mapRedisTtl(value) };
    });
    await writeLayers(writes, steamKey, steamDoc);
  }
  return out;
}

// IGDB sabitleri: game_modes 1 tek oyunculu, 5 MMO, 6 battle royale · genres 36 MOBA
const SINGLE = 1;
const MULTI = 2;
const ENDLESS_MODES = [5, 6];
const ENDLESS_GENRES = [36];

/** Tek bir bitiş ölçütü olmayan oyun mu (çok oyunculu, servis). Bilinmiyorsa "unknown" */
export function kindOf(g: { game_modes?: number[]; genres?: number[]; name?: string } | undefined, ttb: TtbTimes | null): GameKind {
  if (g?.name && isEndless(g.name)) return "endless";
  const modes = g?.game_modes || [];
  const genres = g?.genres || [];
  if (modes.length && !modes.includes(SINGLE)) return "endless";
  if (modes.some((m) => ENDLESS_MODES.includes(m)) || genres.some((x) => ENDLESS_GENRES.includes(x))) return "endless";
  // Tek oyunculu modu "eğitim" kadar olan çok oyunculu oyunlar (ör. CS2: ana hikâye 1 saat)
  if (modes.includes(MULTI) && ttb?.main != null && ttb.main < 2) return "endless";
  return ttb?.main ? "story" : "unknown";
}

/**
 * Elle girilen süreler (saat), IGDB kimliğiyle: IGDB'de süresi olmayan ya da bozuk olan oyunlar.
 * Kaynak: HowLongToBeat.
 */
const MANUAL_TTB: Record<number, [main: number, extra: number, full: number]> = {
  125642: [35.5, 53, 81.5], // Path of Exile 2 (IGDB: 4 / 48.7 / 8)
  52189: [60, 80, 200], // Grand Theft Auto VI (IGDB: 837 / 3678 / 180; yeni oyun, basın ve ilk oyuncu tahminleri, Aralık 2026)
  76888: [13, 18.5, 47.5], // Bayonetta 3 (IGDB: kayıt yok)
};
/** Finali olmayan oyunlar: HowLongToBeat'in oynama biçimine göre ortalamaları (saat) */
const MANUAL_MODES: Record<number, [solo: number, coop: number, versus: number]> = {
  185258: [106, 129, 156], // ARC Raiders
};
function manualTtb(igdbId: number): TtbTimes | null {
  const x = MANUAL_MODES[igdbId];
  if (x) return { main: x[0], extra: x[1], full: x[2], count: TTB_MIN_SAMPLES, updatedAt: null, manual: true, modes: true };
  const m = MANUAL_TTB[igdbId];
  return m ? { main: m[0], extra: m[1], full: m[2], count: TTB_MIN_SAMPLES, updatedAt: null, manual: true } : null;
}

const toFacts = (s: StoredFacts): GameFacts => {
  const manual = manualTtb(s.igdbId);
  const clean = cleanTtb(s.ttb);
  return {
    igdbId: s.igdbId,
    name: s.name,
    ttb: manual || clean,
    kind: s.name ? kindOf({ game_modes: s.modes, genres: s.genres, name: s.name }, clean || manual) : "unknown",
  };
};

type TtbRow = { game_id: number; hastily?: number; normally?: number; completely?: number; count?: number; updated_at?: number };
type GameRow = { id: number; name?: string; game_modes?: number[]; genres?: number[]; parent_game?: number; version_parent?: number };
const toHours = (s?: number) => (s && s > 0 ? Math.round((s / 3600) * 10) / 10 : null);

/** IGDB oyunlarının süreleri ve türü (IGDB'de olmayanlar haritada yer almaz) */
export async function gameFacts(igdbIds: number[]): Promise<Map<number, GameFacts>> {
  const out = new Map<number, GameFacts>();
  const { found, missing } = await readLayers<StoredFacts>(uniq(igdbIds), factsKey, factsDoc, (f) => factsFresh(f), factsRedisTtl);
  for (const [id, f] of found) if (f.name) out.set(id, toFacts(f));
  if (!missing.length || !hasIgdbCredentials()) return out;

  for (const part of chunks(missing, BATCH)) {
    let games: GameRow[];
    let times: TtbRow[];
    try {
      const where = `where id = (${part.join(",")}); limit 500;`;
      games = await igdbQueued<GameRow[]>("games", `fields name,game_modes,genres,parent_game,version_parent; ${where}`);
      // Port / sürümlerin ana oyunları da sorulur
      const parents = uniq(games.flatMap((g) => [g.parent_game || 0, g.version_parent || 0])).filter((x) => !part.includes(x));
      const ttbIds = [...part, ...parents];
      times = await igdbQueued<TtbRow[]>(
        "game_time_to_beats",
        `fields game_id,hastily,normally,completely,count,updated_at; where game_id = (${ttbIds.join(",")}); limit 500;`
      );
    } catch {
      continue;
    }
    const byGame = new Map(games.map((g) => [g.id, g]));
    const byTime = new Map(times.map((t) => [t.game_id, t]));
    const now = Date.now();
    const writes = part.map((id) => {
      const g = byGame.get(id);
      // Kendi kaydı ve ana oyun(lar)ı içinden en çok oyuncuya dayanan süre (eşitse kendi kaydı);
      // ana hikâye süresi olan kayıt, yalnızca yan içerik süresi olandan önce gelir
      const known = [id, g?.parent_game || 0, g?.version_parent || 0]
        .filter((x) => x > 0)
        .map((x) => byTime.get(x))
        .filter((x): x is TtbRow => !!x && ((x.hastily || 0) > 0 || (x.normally || 0) > 0));
      const withMain = known.filter((x) => (x.hastily || 0) > 0);
      const cands = withMain.length ? withMain : known;
      const t = g ? cands.reduce<TtbRow | undefined>((best, c) => (!best || (Number(c.count) || 0) > (Number(best.count) || 0) ? c : best), undefined) : undefined;
      const ttb: TtbTimes | null =
        g && t
          ? {
              main: toHours(t.hastily),
              extra: toHours(t.normally),
              full: toHours(t.completely),
              count: Number(t.count) || 0,
              updatedAt: t.updated_at ? t.updated_at * 1000 : null,
            }
          : null;
      const stored: StoredFacts = {
        v: FACTS_V,
        igdbId: id,
        name: String(g?.name || ""),
        ttb,
        ttbFrom: t && t.game_id !== id ? t.game_id : null,
        modes: g?.game_modes || [],
        genres: g?.genres || [],
        fetchedAt: now,
      };
      if (stored.name) out.set(id, toFacts(stored));
      return { id, value: stored, ttl: factsRedisTtl(stored) };
    });
    await writeLayers(writes, factsKey, factsDoc);
  }
  return out;
}

/* ------------------------------------------------------------------ ad → IGDB
 * PlayStation / Xbox / Epic / Nintendo kimlik vermez, yalnızca ad verir. Ad IGDB'de aranır ve
 * YALNIZCA normalize edilmiş ad birebir aynıysa eşleşir (ana oyun > remake/remaster > diğerleri;
 * eşitse en çok oy alan). Emin olunamazsa eşleşme yok sayılır: yanlış oyun eklemektense eklememek.
 *   igdb_name_map/{ad_anahtarı}  { igdbId (0: eşleşme yok), name, fetchedAt }
 */
type StoredName = { igdbId: number; name: string; fetchedAt: number };
const nameKeyOf = (s: string) => normNameLocal(s).replace(/ /g, "_").slice(0, 300);
const nameRedis = (k: string) => `ttb:name:v1:${k}`;
const nameDoc = (k: string) => `igdb_name_map/${k}`;
const nameFresh = (m: StoredName, now = Date.now()) => (m.igdbId > 0 ? now - m.fetchedAt < 180 * DAY_MS : now - m.fetchedAt < MISS_RECHECK_MS);


/** Ad → IGDB kimliği (anahtar: normalize ad). Bulunamayanlar haritada yer almaz. */
export async function nameToIgdb(names: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const byKey = new Map<string, string>();
  for (const n of names) {
    const k = nameKeyOf(n);
    if (k && !byKey.has(k)) byKey.set(k, n);
  }
  const missing: string[] = [];
  await Promise.all(
    [...byKey.keys()].map(async (k) => {
      const hit = await cacheGet<StoredName>(nameRedis(k)).catch(() => null);
      if (hit && nameFresh(hit)) {
        if (hit.igdbId > 0) out.set(normNameLocal(byKey.get(k)!), hit.igdbId);
      } else missing.push(k);
    })
  );
  let still = missing;
  if (missing.length) {
    try {
      const docs = await docBatchGet(missing.map(nameDoc));
      still = [];
      for (const k of missing) {
        const d = docs.get(nameDoc(k)) as StoredName | undefined;
        if (d && typeof d.fetchedAt === "number" && nameFresh(d)) {
          if (d.igdbId > 0) out.set(normNameLocal(byKey.get(k)!), d.igdbId);
          await cacheSet(nameRedis(k), d, d.igdbId > 0 ? REDIS_TTL_SEC : REDIS_SHORT_TTL_SEC).catch(() => {});
        } else still.push(k);
      }
    } catch {
      still = missing;
    }
  }
  if (!still.length || !hasIgdbCredentials()) return out;

  const ops: WriteOp[] = [];
  for (const k of still.slice(0, 10)) {
    const name = byKey.get(k)!;
    let rows: NameHit[];
    try {
      const q = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      rows = await igdbQueued<NameHit[]>(
        "games",
        `search "${q}"; fields id,name,game_type,total_rating_count,alternative_names.name; limit 20;`
      );
    } catch {
      continue; // IGDB yoksa "eşleşme yok" yazılmaz
    }
    const value: StoredName = { igdbId: pickByName(rows, name), name, fetchedAt: Date.now() };
    if (value.igdbId) out.set(normNameLocal(name), value.igdbId);
    await cacheSet(nameRedis(k), value, value.igdbId ? REDIS_TTL_SEC : REDIS_SHORT_TTL_SEC).catch(() => {});
    ops.push({ type: "set", path: nameDoc(k), data: value as unknown as Record<string, unknown> });
  }
  if (ops.length) await docCommitChunked(ops).catch(() => {});
  return out;
}

/** Liste kartı için oyun verisi (RAWG biçimi). Redis'te 7 gün tutulur. */
export async function igdbCardGames(ids: number[]): Promise<Map<number, Record<string, any>>> {
  const out = new Map<number, Record<string, any>>();
  const need: number[] = [];
  for (const id of uniq(ids)) {
    const hit = await cacheGet<Record<string, any>>(`igdb:card:v1:${id}`).catch(() => null);
    if (hit) out.set(id, hit);
    else need.push(id);
  }
  if (!need.length || !hasIgdbCredentials()) return out;
  try {
    const { IGDB_LIST_FIELDS } = await import("../../integrations/igdb/igdb");
    const { mapIgdbGameToRawgShape } = await import("../../integrations/igdb/igdbMap");
    const rows = await igdbQueued<any[]>("games", `fields ${IGDB_LIST_FIELDS}; where id = (${need.join(",")}); limit 50;`);
    for (const g of rows || []) {
      const card = mapIgdbGameToRawgShape(g);
      out.set(g.id, card);
      await cacheSet(`igdb:card:v1:${g.id}`, card, 7 * 24 * 3600).catch(() => {});
    }
  } catch {
    /* kart verisi yoksa oyun bu turda eklenmez */
  }
  return out;
}
