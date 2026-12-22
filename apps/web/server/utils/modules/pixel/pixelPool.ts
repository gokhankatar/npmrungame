/**
 * Piksel Avı görsel havuzu: tanınmış oyunlar (IGDB, en çok oylanan) + tanınmış film ve diziler (kendi TMDB kataloğumuz).
 * Oyun listesi haftada bir IGDB'den alınıp `pixel_pool/games` belgesinde tutulur; IGDB'ye her oyunda gidilmez.
 */
import { pixelNorm, type PixelHit, type PixelKind } from "~/utils/pixel/pixelHunt";
import { docGet, docCommit } from "../../infra/docStore";
import { hasIgdbCredentials, igdbFetch, igdbImageUrl } from "../../integrations/igdb/igdb";
import { safeContentWhereParts } from "../../integrations/igdb/igdbFilters";
import { loadCatalog } from "../watch/mediaCatalog";

export type PoolItem = { ref: string; kind: PixelKind; name: string; alts: string[]; year: number | null; img: string; weight: number };

const GAMES_DOC = "pixel_pool/games";
const GAMES_TTL_MS = 7 * 86_400_000;
const MEM_MS = 15 * 60_000;
/** Az tanınan film / dizi havuza girmez */
const MEDIA_MIN_VOTES = 2500;
const MEDIA_MAX = 500;

type IgdbRow = { id: number; name?: string; cover?: { image_id?: string }; alternative_names?: { name?: string }[]; first_release_date?: number; total_rating_count?: number };

async function fetchGames(): Promise<PoolItem[]> {
  const where = [...safeContentWhereParts(), "cover != null", "total_rating_count > 250", "version_parent = null"].join(" & ");
  const rows: IgdbRow[] = [];
  for (const offset of [0, 500]) {
    const page = await igdbFetch<IgdbRow[]>(
      "games",
      `fields name,cover.image_id,alternative_names.name,first_release_date,total_rating_count; where ${where}; sort total_rating_count desc; limit 500; offset ${offset};`,
      { timeout: 15_000, retry: 1 }
    );
    rows.push(...page);
    if (page.length < 500) break;
  }
  return rows.flatMap((g) => {
    const img = igdbImageUrl(g.cover?.image_id, "cover_big");
    if (!g.name || !img) return [];
    const alts = [...new Set((g.alternative_names || []).map((a) => String(a.name || "").trim()).filter((n) => n && n.length <= 80))].slice(0, 8);
    return [{
      ref: `g${g.id}`,
      kind: "game" as const,
      name: g.name,
      alts,
      year: g.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
      img,
      weight: Number(g.total_rating_count) || 0,
    }];
  });
}

let gamesMem: { at: number; items: PoolItem[] } | null = null;
async function games(): Promise<PoolItem[]> {
  if (gamesMem && Date.now() - gamesMem.at < MEM_MS) return gamesMem.items;
  const saved = await docGet(GAMES_DOC).catch(() => null);
  let items: PoolItem[] = Array.isArray(saved?.items) ? saved!.items : [];
  if ((!items.length || Date.now() - Number(saved?.at || 0) > GAMES_TTL_MS) && hasIgdbCredentials()) {
    try {
      const fresh = await fetchGames();
      if (fresh.length >= 50) {
        items = fresh;
        await docCommit([{ type: "set", path: GAMES_DOC, data: { at: Date.now(), items } }]);
      }
    } catch (e) {
      console.warn("[pixel] oyun havuzu yenilenemedi:", e);
    }
  }
  gamesMem = { at: Date.now(), items };
  return items;
}

let mediaMem: { at: number; items: PoolItem[] } | null = null;
async function media(): Promise<PoolItem[]> {
  if (mediaMem && Date.now() - mediaMem.at < MEM_MS) return mediaMem.items;
  const cat = await loadCatalog().catch(() => new Map());
  const items: PoolItem[] = [...cat.values()]
    .filter((d: any) => d.poster && Number(d.votes) >= MEDIA_MIN_VOTES)
    .sort((a: any, b: any) => Number(b.votes) - Number(a.votes))
    .slice(0, MEDIA_MAX)
    .map((d: any) => ({
      ref: `${d.kind === "film" ? "m" : "t"}${d.tmdb}`,
      kind: d.kind === "film" ? ("film" as const) : ("series" as const),
      name: String(d.titleEn || d.title || d.orig),
      alts: [...new Set([d.title, d.orig].map((x: unknown) => String(x || "").trim()).filter(Boolean))].filter((n) => n !== d.titleEn),
      year: Number(d.year) || null,
      img: `https://image.tmdb.org/t/p/w342${d.poster}`,
      weight: Number(d.votes) || 0,
    }));
  mediaMem = { at: Date.now(), items };
  return items;
}

/** Tüm havuz (oyunlar + film ve diziler) */
export async function pixelPool(): Promise<PoolItem[]> {
  const [g, m] = await Promise.all([games(), media()]);
  return [...g, ...m];
}

export async function poolItem(ref: string): Promise<PoolItem | null> {
  return (await pixelPool()).find((p) => p.ref === ref) ?? null;
}

/** Tarihten (ya da başka bir tohumdan) her seferinde aynı çıkan seçim */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Tohuma göre n farklı öğe; tür verilmezse oyun ve film/dizi karışık gelir */
export async function pickItems(seed: string, n: number, kind?: PixelKind): Promise<PoolItem[]> {
  const pool = (await pixelPool()).filter((p) => !kind || p.kind === kind);
  if (!pool.length) throw createError({ statusCode: 503, statusMessage: "pool_empty" });
  const out: PoolItem[] = [];
  const used = new Set<number>();
  for (let i = 0; out.length < Math.min(n, pool.length) && i < n * 20; i++) {
    const idx = hash(`${seed}:${i}`) % pool.length;
    if (used.has(idx)) continue;
    used.add(idx);
    out.push(pool[idx]!);
  }
  return out;
}

/** Tahmin kutusunun önerileri: yalnızca o türden (oyun / film / dizi) ve yalnızca ad */
export async function searchPool(q: string, kind: PixelKind, max = 8): Promise<PixelHit[]> {
  const nq = pixelNorm(q);
  if (nq.length < 2) return [];
  const tokens = nq.split(" ");
  const scored: { p: PoolItem; s: number }[] = [];
  for (const p of await pixelPool()) {
    if (p.kind !== kind) continue;
    let best = 0;
    for (const n of [p.name, ...p.alts]) {
      const nn = pixelNorm(n);
      let s = 0;
      if (nn === nq) s = 1000;
      else if (nn.startsWith(nq)) s = 600;
      else if (nn.includes(nq)) s = 400;
      else if (tokens.every((t) => nn.includes(t))) s = 250;
      best = Math.max(best, s);
    }
    if (best) scored.push({ p, s: best + Math.min(100, p.weight / 100) });
  }
  return scored
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map(({ p }) => ({ ref: p.ref, name: p.name, year: p.year, kind: p.kind }));
}

/** Serbest yazılan tahmin doğru mu (ref seçilmediyse) */
export const nameMatches = (p: Pick<PoolItem, "name" | "alts">, text: string) => {
  const t = pixelNorm(text);
  return !!t && [p.name, ...p.alts].some((n) => pixelNorm(n) === t);
};
