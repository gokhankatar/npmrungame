/**
 * Kendi film / dizi kataloğumuz: TMDB'den azar azar alınıp tmdb_media koleksiyonuna yazılır.
 * Worker 10 dakikada bir /api/cron/media-sync'i çağırır; her tur ~40 sn çalışır.
 *
 *   tmdb_media/{m123 | t456}   MediaDoc (watchFit.ts)
 *   ops/tmdb_sync              { cursor: { [kaynak]: sayfa }, doneAt: { [kaynak]: ms }, queue: anahtar[], trQueue: anahtar[], trendAt, providersAt, last }
 *   ops/tmdb_providers         { list: WatchProvider[], at }
 *
 * Kurallar: TMDB verisi en fazla 6 ay saklanabilir; 5 aydan eski kayıt yenilenir. Ziyaretçi isteği TMDB'ye gitmez.
 *
 * Türkçe konusu olmayan yapımın İngilizce konusu her turda ~25'erli çevrilir (Gemini) ve ovTrAi alanına yazılır.
 * Yapay zekâ çevirisi ayrı alandadır: gerekirse yalnızca o alan silinir.
 */
import { mediaKey, TMDB_GENRE, type MediaDoc, type WatchGenre, type WatchKind, type WatchProvider } from "~/utils/watch/watchFit";
import { docBatchGet, docCommit, docGet, docList, type WriteOp } from "../../infra/docStore";
import { tmdb, tmdbConfigured, TmdbError } from "../../integrations/tmdb/tmdb";
import { translateConfigured, translateToTurkish } from "../translate/translateTr";

const COLL = "tmdb_media";
const STATE = "ops/tmdb_sync";
const PROV = "ops/tmdb_providers";
const DOC_V = 1;
const DAY = 86_400_000;
/** Bundan eski kayıt yenilenir (TMDB sınırı 6 ay) */
const STALE_MS = 150 * DAY;
/** Biten liste bu kadar sonra baştan taranır (yeni çıkanlar için) */
const RELIST_MS = 30 * DAY;
const BUDGET_MS = 40_000;
const QUEUE_MAX = 400;
/** Bir turda çevrilen konu sayısı ve çeviri kuyruğunun sınırı */
const TR_BATCH = 25;
const TR_QUEUE_MAX = 20_000;
/** Dizide haber, talk show, reality ve pembe dizi alınmaz */
const TV_SKIP_GENRES = new Set([10763, 10764, 10766, 10767]);

type Source = { key: string; kind: WatchKind; path: string; params: Record<string, string | number>; max: number };
const MON = "flatrate|free|ads";
/** Taranan listeler: en çok oylananlar, Türkiye'de platformda olanlar ve yerli yapımlar */
const SOURCES: Source[] = [
  { key: "m:votes", kind: "film", path: "/discover/movie", params: { sort_by: "vote_count.desc", "vote_count.gte": 200 }, max: 300 },
  { key: "t:votes", kind: "series", path: "/discover/tv", params: { sort_by: "vote_count.desc", "vote_count.gte": 100 }, max: 150 },
  { key: "m:tr", kind: "film", path: "/discover/movie", params: { sort_by: "popularity.desc", watch_region: "TR", with_watch_monetization_types: MON, "vote_count.gte": 50 }, max: 100 },
  { key: "t:tr", kind: "series", path: "/discover/tv", params: { sort_by: "popularity.desc", watch_region: "TR", with_watch_monetization_types: MON, "vote_count.gte": 30 }, max: 80 },
  { key: "m:local", kind: "film", path: "/discover/movie", params: { sort_by: "vote_count.desc", with_origin_country: "TR", "vote_count.gte": 20 }, max: 30 },
  { key: "t:local", kind: "series", path: "/discover/tv", params: { sort_by: "vote_count.desc", with_origin_country: "TR", "vote_count.gte": 10 }, max: 20 },
];

type SyncState = {
  cursor: Record<string, number>;
  doneAt: Record<string, number>;
  queue: string[];
  trQueue: string[];
  trendAt: number;
  providersAt: number;
  /** Sıradaki liste kaynağı */
  rr?: number;
  /** Haftanın trendleri (film ve dizi karışık, TMDB sırasıyla) */
  trend?: string[];
  last?: { at: number; added: number; refreshed: number; skipped: number; pages: number; errors: number; translated: number; ms: number };
};

const keyOf = (kind: WatchKind, id: number) => mediaKey(kind, id);
const parseKey = (k: string): { kind: WatchKind; id: number } | null => {
  const m = /^([mt])(\d+)$/.exec(k);
  return m ? { kind: m[1] === "m" ? "film" : "series", id: Number(m[2]) } : null;
};

/* ------------------------------------------------------------------ dizin (hangi kayıt ne zaman alındı) */

let index: { at: number; map: Map<string, number> } | null = null;
async function loadIndex(): Promise<Map<string, number>> {
  if (index && Date.now() - index.at < 10 * 60_000) return index.map;
  const rows = await docList(COLL, ["fetchedAt"]);
  index = { at: Date.now(), map: new Map(rows.map((r) => [r.id, Number(r.data.fetchedAt) || 0])) };
  return index.map;
}

/* ------------------------------------------------------------------ TMDB → MediaDoc */

const year = (d: unknown) => (/^\d{4}/.test(String(d || "")) ? Number(String(d).slice(0, 4)) : null);
const str = (v: unknown, max = 600) => String(v ?? "").trim().slice(0, max);

export function toMediaDoc(kind: WatchKind, d: any): MediaDoc {
  const ids: number[] = (d.genres || []).map((g: any) => Number(g.id));
  const genres = [...new Set(ids.flatMap((id) => TMDB_GENRE[id] || []))] as WatchGenre[];
  const kw = ((kind === "film" ? d.keywords?.keywords : d.keywords?.results) || [])
    .map((k: any) => str(k.name, 60).toLowerCase())
    .filter(Boolean)
    .slice(0, 30);
  const tr = d["watch/providers"]?.results?.TR || {};
  const prov = [...new Set([...(tr.flatrate || []), ...(tr.free || []), ...(tr.ads || [])].map((p: any) => Number(p.provider_id)).filter(Boolean))] as number[];
  const en = (d.translations?.translations || []).find((t: any) => t.iso_639_1 === "en")?.data || {};
  const orig = str(kind === "film" ? d.original_title : d.original_name, 200);
  const title = str(kind === "film" ? d.title : d.name, 200) || orig;
  const titleEn = str(kind === "film" ? en.title : en.name, 200) || (d.original_language === "en" ? orig : title);
  const runtime = kind === "film" ? Number(d.runtime) || null : Number(d.episode_run_time?.[0] || d.last_episode_to_air?.runtime || d.next_episode_to_air?.runtime) || null;
  const country = kind === "film" ? (d.production_countries || []).map((c: any) => str(c.iso_3166_1, 2)) : (d.origin_country || []).map((c: any) => str(c, 2));
  const votes = Number(d.vote_count) || 0;
  const skip =
    !!d.adult ||
    !d.poster_path ||
    votes < (country.includes("TR") ? 10 : 30) ||
    (kind === "series" && ids.some((id) => TV_SKIP_GENRES.has(id))) ||
    (kind === "film" && ids.length === 1 && ids[0] === 10770);
  return {
    v: DOC_V,
    kind,
    tmdb: Number(d.id),
    title,
    titleEn,
    orig,
    year: year(kind === "film" ? d.release_date : d.first_air_date),
    genres,
    kw,
    runtime,
    seasons: kind === "series" ? Number(d.number_of_seasons) || null : null,
    episodes: kind === "series" ? Number(d.number_of_episodes) || null : null,
    rating: Math.round((Number(d.vote_average) || 0) * 10) / 10,
    votes,
    pop: Math.round((Number(d.popularity) || 0) * 10) / 10,
    poster: d.poster_path || null,
    backdrop: d.backdrop_path || null,
    country: [...new Set(country)].filter(Boolean) as string[],
    lang: str(d.original_language, 5),
    coll: kind === "film" ? Number(d.belongs_to_collection?.id) || null : null,
    prov,
    ovTr: str(d.overview, 700),
    ovEn: str(en.overview, 700),
    ...(skip ? { skip: true } : {}),
    fetchedAt: Date.now(),
  };
}

async function details(kind: WatchKind, id: number): Promise<MediaDoc | null> {
  try {
    const d = await tmdb(`/${kind === "film" ? "movie" : "tv"}/${id}`, { language: "tr-TR", append_to_response: "keywords,watch/providers,translations" });
    return toMediaDoc(kind, d);
  } catch (e) {
    // Silinmiş kayıt: bir daha sorulmasın
    if (e instanceof TmdbError && e.status === 404) return { ...toMediaDoc(kind, { id }), skip: true };
    throw e;
  }
}

/* ------------------------------------------------------------------ platformlar */

async function refreshProviders() {
  const [m, t] = await Promise.all(["movie", "tv"].map((k) => tmdb(`/watch/providers/${k}`, { watch_region: "TR", language: "tr-TR" })));
  const by = new Map<number, WatchProvider & { prio: number }>();
  for (const p of [...(m.results || []), ...(t.results || [])]) {
    const id = Number(p.provider_id);
    if (!id || by.has(id)) continue;
    by.set(id, { id, name: str(p.provider_name, 60), logo: String(p.logo_path || ""), prio: Number(p.display_priorities?.TR ?? p.display_priority ?? 999) });
  }
  const list = [...by.values()].sort((a, b) => a.prio - b.prio).slice(0, 60);
  await docCommit([{ type: "set", path: PROV, data: { list, at: Date.now() } }]);
}

export async function watchProviders(): Promise<WatchProvider[]> {
  return ((await docGet(PROV).catch(() => null))?.list || []).map((p: any) => ({ id: Number(p.id), name: String(p.name), logo: String(p.logo) }));
}

/* ------------------------------------------------------------------ tur */

export async function runMediaSync(budgetMs = BUDGET_MS) {
  if (!tmdbConfigured()) return { skipped: "no_tmdb_key" };
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  const raw = (await docGet(STATE).catch(() => null)) || {};
  const st: SyncState = {
    cursor: raw.cursor || {},
    doneAt: raw.doneAt || {},
    queue: Array.isArray(raw.queue) ? raw.queue.map(String) : [],
    trQueue: Array.isArray(raw.trQueue) ? raw.trQueue.map(String) : [],
    trendAt: Number(raw.trendAt) || 0,
    providersAt: Number(raw.providersAt) || 0,
    rr: Number(raw.rr) || 0,
    trend: Array.isArray(raw.trend) ? raw.trend.map(String) : [],
  };
  const idx = await loadIndex();
  const queued = new Set(st.queue);
  const trQueued = new Set(st.trQueue);
  const out = { added: 0, refreshed: 0, skipped: 0, pages: 0, errors: 0, translated: 0 };

  // Önce çeviri: bir toplu istek (~10-20 sn); ayrıntı işi kalan süreyi kullanır
  if (st.trQueue.length && translateConfigured()) {
    const keys = st.trQueue.slice(0, TR_BATCH);
    const docs = await docBatchGet(keys.map((k) => `${COLL}/${k}`)).catch(() => null);
    if (docs) {
      const items = keys.flatMap((k) => {
        const d = docs.get(`${COLL}/${k}`);
        if (!d || d.skip || d.ovTr || d.ovTrAi || !d.ovEn) return [];
        return [{ id: k, text: String(d.ovEn), about: `${d.kind === "film" ? "film" : "dizi"}: ${d.titleEn || d.title}` }];
      });
      const tr = items.length ? await translateToTurkish(items, 22_000) : new Map<string, string>();
      const ops: WriteOp[] = [...tr].map(([k, text]) => ({ type: "set", path: `${COLL}/${k}`, data: { ovTrAi: text }, mustExist: true }));
      if (ops.length) await docCommit(ops).catch(() => out.errors++);
      out.translated = ops.length;
      // İstek tümden başarısızsa kuyruk olduğu gibi kalır; yalnızca bazıları çevrilemediyse onlar sona atılır
      if (tr.size || !items.length) {
        const failed = items.filter((x) => !tr.has(x.id)).map((x) => x.id);
        st.trQueue = [...st.trQueue.slice(TR_BATCH), ...failed];
      }
    }
  }
  const enqueue = (kind: WatchKind, id: number) => {
    const k = keyOf(kind, id);
    if (!id || idx.has(k) || queued.has(k) || st.queue.length >= QUEUE_MAX) return;
    st.queue.push(k);
    queued.add(k);
  };

  if (Date.now() - st.providersAt > 7 * DAY) {
    await refreshProviders().then(() => (st.providersAt = Date.now())).catch(() => out.errors++);
  }
  if (Date.now() - st.trendAt > DAY) {
    try {
      const lists: string[][] = [[], []];
      for (const [i, k] of (["movie", "tv"] as const).entries()) {
        for (let page = 1; page <= 3; page++) {
          const r = await tmdb(`/trending/${k}/week`, { page, language: "tr-TR" });
          out.pages++;
          for (const x of r.results || []) {
            const kind: WatchKind = k === "movie" ? "film" : "series";
            enqueue(kind, Number(x.id));
            lists[i]!.push(keyOf(kind, Number(x.id)));
          }
        }
      }
      // Film, dizi, film, dizi… diye karıştırılır
      st.trend = Array.from({ length: Math.max(lists[0]!.length, lists[1]!.length) }, (_, i) => [lists[0]![i], lists[1]![i]]).flat().filter(Boolean).slice(0, 80) as string[];
      st.trendAt = Date.now();
    } catch {
      out.errors++;
    }
  }

  // Süre bitene kadar: listeden topla → ayrıntıları al. İş kalmazsa erken biter
  const done = new Set<string>();
  for (let pass = 0; pass < 10 && left() > 8_000 && out.errors <= 20; pass++) {
    const before = done.size + out.pages;
    // Listelerden yeni kayıt topla (kuyruk dolana kadar)
    for (let guard = 0; guard < 12 && st.queue.length < 120 && left() > 8_000; guard++) {
      // Kaynaklar sırayla döner: film, dizi, Türkiye'de platformda olanlar ve yerli yapımlar birlikte dolar
      const open = SOURCES.filter((s) => !(st.doneAt[s.key] && Date.now() - st.doneAt[s.key]! < RELIST_MS));
      if (!open.length) break;
      st.rr = ((st.rr || 0) + 1) % 1_000_000;
      const src = open[st.rr % open.length]!;
      if (st.doneAt[src.key]) {
        delete st.doneAt[src.key];
        st.cursor[src.key] = 1;
      }
      const page = st.cursor[src.key] || 1;
      try {
        const r = await tmdb(src.path, { ...src.params, page, include_adult: "false", language: "tr-TR" });
        out.pages++;
        for (const x of r.results || []) enqueue(src.kind, Number(x.id));
        const last = Math.min(src.max, Number(r.total_pages) || 0);
        if (page >= last) {
          st.doneAt[src.key] = Date.now();
          st.cursor[src.key] = 1;
        } else st.cursor[src.key] = page + 1;
      } catch {
        out.errors++;
        break;
      }
    }

    // Ayrıntılar: önce kuyruk, sonra eskiyenler
    const stale = pass === 0 && left() > 5_000 && st.queue.length < 40
      ? [...idx.entries()].filter(([, at]) => Date.now() - at > STALE_MS).sort((a, b) => a[1] - b[1]).slice(0, 80).map(([k]) => k)
      : [];
    const work = [...st.queue, ...stale.filter((k) => !queued.has(k) && !done.has(k))];
    const BATCH = 8;
    for (let i = 0; i < work.length && left() > 4_000; i += BATCH) {
      const part = work.slice(i, i + BATCH);
      const docs = await Promise.all(
        part.map(async (k) => {
          const p = parseKey(k);
          if (!p) return { k, doc: null };
          try {
            return { k, doc: await details(p.kind, p.id) };
          } catch {
            out.errors++;
            return { k, doc: null };
          }
        })
      );
      const ops: WriteOp[] = [];
      for (const { k, doc } of docs) {
        if (!doc) continue;
        const fresh = !idx.has(k);
        ops.push({ type: "set", path: `${COLL}/${k}`, data: doc as unknown as Record<string, unknown> });
        idx.set(k, doc.fetchedAt);
        done.add(k);
        if (!doc.skip && !doc.ovTr && doc.ovEn && st.trQueue.length < TR_QUEUE_MAX && !trQueued.has(k)) {
          st.trQueue.push(k);
          trQueued.add(k);
        }
        if (doc.skip) out.skipped++;
        else if (fresh) out.added++;
        else out.refreshed++;
      }
      // Hatalı kayıtlar kuyrukta kalır, sonraki turda yeniden denenir
      if (ops.length) await docCommit(ops);
      if (out.errors > 20) break;
    }
    st.queue = st.queue.filter((k) => !done.has(k));
    if (done.size + out.pages === before) break;
  }
  if (out.added || out.refreshed) catalogMem = null;

  st.last = { at: Date.now(), ...out, ms: Date.now() - started };
  await docCommit([{ type: "set", path: STATE, data: st as unknown as Record<string, unknown> }]);
  return { ...st.last, queue: st.queue.length, catalog: idx.size };
}

/* ------------------------------------------------------------------ öneri için katalog */

/** Öneride kullanılan alanlar (özetler hariç; onlar yalnızca gösterilecek kartlar için okunur) */
const CARD_FIELDS = ["kind", "tmdb", "title", "titleEn", "orig", "year", "genres", "kw", "runtime", "seasons", "episodes", "rating", "votes", "pop", "poster", "backdrop", "country", "lang", "coll", "prov", "skip", "fetchedAt"];
const CATALOG_TTL_MS = 15 * 60_000;
let catalogMem: { at: number; rows: Map<string, MediaDoc> } | null = null;
let loading: Promise<Map<string, MediaDoc>> | null = null;

export async function loadCatalog(): Promise<Map<string, MediaDoc>> {
  if (catalogMem && Date.now() - catalogMem.at < CATALOG_TTL_MS) return catalogMem.rows;
  loading ??= (async () => {
    try {
      const rows = await docList(COLL, CARD_FIELDS);
      const map = new Map<string, MediaDoc>();
      for (const r of rows) {
        const d = r.data as MediaDoc;
        if (d.skip || !d.poster) continue;
        map.set(r.id, { ...d, genres: d.genres || [], kw: d.kw || [], prov: d.prov || [], country: d.country || [] });
      }
      catalogMem = { at: Date.now(), rows: map };
      return map;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

/**
 * Katalogda olmayan bir yapım arandığında TMDB'de bulur, ayrıntısını çekip kataloğa ekler (katalog kendiliğinden büyür).
 * Aynı arama 30 dk boyunca TMDB'ye tekrar gitmez.
 */
const searchMemo = new Map<string, { at: number; keys: string[] }>();
export async function findOnTmdb(q: string, kind: WatchKind | ""): Promise<MediaDoc[]> {
  if (!tmdbConfigured() || q.length < 3) return [];
  const memoKey = `${kind}|${q}`;
  const cat = await loadCatalog();
  const hit = searchMemo.get(memoKey);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.keys.map((k) => cat.get(k)).filter(Boolean) as MediaDoc[];
  if (searchMemo.size > 500) searchMemo.clear();
  const path = kind === "film" ? "/search/movie" : kind === "series" ? "/search/tv" : "/search/multi";
  const res = await tmdb<{ results?: any[] }>(path, { query: q, language: "tr-TR", include_adult: false }).catch(() => ({ results: [] as any[] }));
  const found = (res.results || [])
    .map((r) => ({ kind: (kind || (r.media_type === "movie" ? "film" : r.media_type === "tv" ? "series" : "")) as WatchKind | "", id: Number(r.id), votes: Number(r.vote_count) || 0 }))
    .filter((r): r is { kind: WatchKind; id: number; votes: number } => !!r.kind && r.id > 0 && r.votes >= 30)
    .slice(0, 4);
  const docs: MediaDoc[] = [];
  const ops: WriteOp[] = [];
  for (const r of found) {
    const k = keyOf(r.kind, r.id);
    const have = cat.get(k);
    if (have) {
      docs.push(have);
      continue;
    }
    const d = await details(r.kind, r.id).catch(() => null);
    if (!d) continue;
    ops.push({ type: "set", path: `${COLL}/${k}`, data: d as unknown as Record<string, unknown> });
    if (d.skip || !d.poster) continue;
    cat.set(k, d);
    docs.push(d);
  }
  if (ops.length) await docCommit(ops).catch(() => {});
  searchMemo.set(memoKey, { at: Date.now(), keys: docs.map((d) => keyOf(d.kind, d.tmdb)) });
  return docs;
}

/** Gösterilecek kartların özetleri */
export async function overviews(keys: string[]): Promise<Map<string, { tr: string; en: string }>> {
  const out = new Map<string, { tr: string; en: string }>();
  if (!keys.length) return out;
  for (const [path, d] of await docBatchGet(keys.map((k) => `${COLL}/${k}`))) {
    out.set(path.slice(COLL.length + 1), { tr: String(d.ovTr || d.ovTrAi || ""), en: String(d.ovEn || "") });
  }
  return out;
}

export async function catalogStats() {
  const cat = await loadCatalog();
  let films = 0;
  for (const d of cat.values()) if (d.kind === "film") films++;
  return { films, series: cat.size - films };
}

export async function trendKeys(): Promise<string[]> {
  const s = (await docGet(STATE).catch(() => null)) as Partial<SyncState> | null;
  return Array.isArray(s?.trend) ? s!.trend!.map(String) : [];
}

export async function syncState() {
  return (await docGet(STATE).catch(() => null)) as Partial<SyncState> | null;
}
