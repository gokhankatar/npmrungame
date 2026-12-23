/**
 * Sahne ile film / dizi bulma: üye aklındaki hikâyeyi bir iki cümleyle yazar, özeti en çok benzeyen yapımlar gelir.
 *
 * Nasıl: her yapımın özeti (İngilizce, yoksa Türkçe) + anahtar kelimeleri çok dilli küçük bir modelle
 * (multilingual-e5-small, ~120 MB, sunucuda yerel çalışır, dışarıya istek ve ücret yok) 384 sayılık bir
 * "anlam vektörüne" çevrilir ve tmdb_emb/{anahtar} içinde saklanır (int8, ~0,5 KB). Arama metni de aynı
 * modelle vektöre çevrilir; en yakın vektörler (kosinüs) + biraz kalite puanı = sonuç.
 *
 * Vektörler film kataloğu cron'unda, senkrondan artan sürede azar azar hesaplanır (runEmbedSync).
 * Model ilk kullanımda yüklenir (diskte yoksa bir kez indirilir; Docker imajında hazır gelir).
 */
import type { FeatureExtractionPipeline } from "@huggingface/transformers";
import { GENRE_NAME, type MediaDoc, type WatchKind } from "~/utils/watch/watchFit";
import { docCommit, docList, type WriteOp } from "../../infra/docStore";
import { loadCatalog, overviews } from "./mediaCatalog";
import { lexScore, sceneTokens } from "./sceneText";

const MODEL = "Xenova/multilingual-e5-small";
/** Metin biçimi ya da model değişirse artırılır: eski vektörler yeniden hesaplanır */
export const EMB_VER = 1;
const COLL = "tmdb_emb";
const DIM = 384;
/** 32'lik grup + ONNX bellek havuzu 1,5 GB'a çıkıp web kopyasını öldürüyordu; 8 + havuzsuz ~640 MB, hız aynı */
const BATCH = 8;
const VEC_TTL_MS = 30 * 60_000;

let extractor: Promise<FeatureExtractionPipeline> | null = null;
function getExtractor(): Promise<FeatureExtractionPipeline> {
  extractor ??= (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    // İmajda hazır gelen model klasörü; yerelde proje içinde .models (git'e girmez)
    env.cacheDir = process.env.MODEL_DIR || `${process.cwd()}/.models`;
    return (await pipeline("feature-extraction", MODEL, {
      dtype: "q8",
      session_options: { enableCpuMemArena: false, intraOpNumThreads: 2 },
    })) as FeatureExtractionPipeline;
  })().catch((e) => {
    extractor = null;
    throw e;
  });
  return extractor;
}

async function embed(texts: string[]): Promise<Float32Array[]> {
  const fe = await getExtractor();
  const out = await fe(texts, { pooling: "mean", normalize: true });
  const data = out.data as Float32Array;
  const vecs = texts.map((_, i) => data.slice(i * DIM, (i + 1) * DIM));
  out.dispose?.();
  return vecs;
}

/** int8'e sıkıştırma: normalize vektörün her elemanı [-1, 1] → [-127, 127] */
const pack = (v: Float32Array) => Buffer.from(Int8Array.from(v, (x) => Math.max(-127, Math.min(127, Math.round(x * 127)))).buffer).toString("base64");
const unpack = (s: string) => {
  const b = Buffer.from(s, "base64");
  return new Int8Array(b.buffer, b.byteOffset, b.byteLength);
};

/**
 * Bir yapımın vektörüne giden metin: ad, türler, anahtar kelimeler ve özet.
 * Özet Türkçe (yoksa İngilizce): üyeler Türkçe yazıyor, model aynı dildeki metni daha yakın bulduğundan
 * özetler karışık dilde olursa Türk yapımları öne çıkıyordu. Yapımların %98'inin Türkçe özeti var.
 */
export function passageOf(d: Pick<MediaDoc, "title" | "titleEn" | "genres" | "kw">, ov: { tr: string; en: string } | undefined): string | null {
  const story = (ov?.tr || ov?.en || "").trim();
  if (story.length < 40) return null;
  const genres = d.genres.map((g) => GENRE_NAME[g]?.[0] || g).join(", ");
  const kw = d.kw.slice(0, 8).join(", ");
  return `passage: ${d.title}. ${genres ? `Türler: ${genres}. ` : ""}${kw ? `Temalar: ${kw}. ` : ""}${story}`.slice(0, 1400);
}

/* ------------------------------------------------------------------ vektörler (bellekte) */

type VecRow = { v: Int8Array; t: Set<string> };
type VecIndex = { rows: Map<string, VecRow>; df: Map<string, number> };
let vecMem: { at: number; idx: VecIndex } | null = null;
let vecLoading: Promise<VecIndex> | null = null;

/** Vektörler + özet kökleri; kökler kelime örtüşmesi için (nadirlik: kaç özette geçtiği) */
async function loadVectors(): Promise<VecIndex> {
  if (vecMem && Date.now() - vecMem.at < VEC_TTL_MS) return vecMem.idx;
  vecLoading ??= (async () => {
    try {
      const rows = await docList(COLL, ["v", "t", "ver"]);
      const map = new Map<string, VecRow>();
      const df = new Map<string, number>();
      for (const r of rows) {
        const d = r.data as { v?: string; t?: string; ver?: number };
        if (d.ver !== EMB_VER) continue;
        const t = new Set(String(d.t || "").split(" ").filter(Boolean));
        for (const w of t) df.set(w, (df.get(w) || 0) + 1);
        // Özeti olmayan yapım boş kayıtla tutulur: cron her turda yeniden denemesin
        map.set(r.id, { v: d.v ? unpack(d.v) : new Int8Array(0), t });
      }
      const idx = { rows: map, df };
      vecMem = { at: Date.now(), idx };
      return idx;
    } finally {
      vecLoading = null;
    }
  })();
  return vecLoading;
}

/* ------------------------------------------------------------------ cron: eksik vektörleri hesapla */

export async function runEmbedSync(budgetMs: number) {
  const started = Date.now();
  const out = { embedded: 0, missing: 0, total: 0, ms: 0 };
  if (budgetMs < 5_000) return out;
  const [cat, have] = await Promise.all([loadCatalog(), loadVectors()]);
  // Çok oylananlar önce: arama ilk günden işe yarasın
  const missing = [...cat.entries()].filter(([k]) => !have.rows.has(k)).sort((a, b) => b[1].votes - a[1].votes);
  out.total = cat.size;
  out.missing = missing.length;
  for (let i = 0; i < missing.length && Date.now() - started < budgetMs - 4_000; i += BATCH) {
    const part = missing.slice(i, i + BATCH);
    const ov = await overviews(part.map(([k]) => k));
    const todo: { k: string; text: string; t: string[] }[] = [];
    const ops: WriteOp[] = [];
    for (const [k, d] of part) {
      const text = passageOf(d, ov.get(k));
      // Özeti olmayan yapım: boş kayıt, her turda yeniden denenmesin (özet gelince sürüm artırılarak yenilenir)
      const o = ov.get(k);
      if (text) todo.push({ k, text, t: sceneTokens(`${d.title} ${o?.tr || o?.en || ""}`) });
      else {
        ops.push({ type: "set", path: `${COLL}/${k}`, data: { v: "", ver: EMB_VER, at: Date.now() } });
        have.rows.set(k, { v: new Int8Array(0), t: new Set() });
      }
    }
    const vecs = todo.length ? await embed(todo.map((t) => t.text)) : [];
    for (const [j, t] of todo.entries()) {
      const v = vecs[j]!;
      const packed = pack(v);
      ops.push({ type: "set", path: `${COLL}/${t.k}`, data: { v: packed, t: t.t.join(" "), ver: EMB_VER, at: Date.now() } });
      have.rows.set(t.k, { v: unpack(packed), t: new Set(t.t) });
      for (const w of t.t) have.df.set(w, (have.df.get(w) || 0) + 1);
    }
    if (ops.length) await docCommit(ops);
    out.embedded += todo.length;
  }
  out.ms = Date.now() - started;
  return out;
}

/* ------------------------------------------------------------------ arama */

/** sim: saf anlam yakınlığı; score: sıralama puanı (yakınlık + biraz kalite) */
export type SceneHit = { key: string; d: MediaDoc; sim: number; score: number };

export async function sceneSearch(text: string, opts: { kind: WatchKind | "any"; limit: number; quality: (d: MediaDoc) => number }): Promise<SceneHit[]> {
  const [cat, idx, [q]] = await Promise.all([loadCatalog(), loadVectors(), embed([`query: ${text}`])]);
  const qt = sceneTokens(text);
  const n = Math.max(1, idx.rows.size);
  const idf = (w: string) => Math.log(1 + n / ((idx.df.get(w) || 0) + 1));
  const hits: SceneHit[] = [];
  for (const [k, { v, t }] of idx.rows) {
    if (!v.length) continue;
    const d = cat.get(k);
    if (!d || (opts.kind !== "any" && d.kind !== opts.kind)) continue;
    let dot = 0;
    for (let i = 0; i < DIM; i++) dot += q![i]! * v[i]!;
    // Anlam yakınlığı asıl ölçü; aynı kelimeleri kullanan özet biraz, iyi yapım çok az öne geçer, çok az oylu bilinmezler geriler
    const sim = dot / 127;
    hits.push({ key: k, d, sim, score: sim + 0.09 * lexScore(qt, t, idf) + 0.025 * opts.quality(d) - (d.votes < 50 ? 0.01 : 0) });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, opts.limit);
}

export async function embedStats() {
  const [cat, idx] = await Promise.all([loadCatalog(), loadVectors()]);
  return { catalog: cat.size, vectors: [...idx.rows.values()].filter((r) => r.v.length).length };
}
