/**
 * "Ne izlesem" öneri motoru (kural tabanlı, makine öğrenmesi yok). Hiç dışarıya gitmez: kendi kataloğumuz + üyenin verisi.
 *
 * Zevk = ruh hali kartları + oynadığı oyunlardan çıkan türler (beğenisine göre ağırlıklı) + beğendiği / beğenmediği yapımlar.
 * Puan = tür uyumu + anahtar kelime uyumu + kalite (oy sayısına göre düzeltilmiş puan) + bilinirlik (ya da "az bilinen" modu)
 *        + oynadığı oyunun uyarlamasıysa büyük bonus. Sonra çeşitlilik: aynı seriden tek film, aynı türe hafif ceza.
 *
 *   watch_fit/{uid}   { taste, marks: { [anahtar]: WatchMark }, markAt: { [anahtar]: ms }, shown: anahtar[], round }
 */
import { gameKey } from "~/utils/games/sameGame";
import { likeScores, tasteKeys, type FitPlay } from "~/utils/play-fit/playFit";
import {
  GAME_TO_WATCH,
  WATCH_MOODS,
  matchesOnly,
  type MediaDoc,
  type WatchCard,
  type WatchGenre,
  type WatchMark,
  type WatchReason,
  type WatchResult,
  type WatchTaste,
} from "~/utils/watch/watchFit";
import { docCommit, docGet, docGetMeta } from "../../infra/docStore";
import { spendWatchToken } from "../play-fit/playFitQuota";
import { fitLibrary } from "../play-fit/playFitLibrary";
import { loadCatalog, overviews } from "./mediaCatalog";
import { collabIndex } from "./watchCollab";
import { collabScore, positives } from "./watchCollabCore";

export type WatchState = {
  taste: WatchTaste | null;
  marks: Record<string, WatchMark>;
  markAt: Record<string, number>;
  shown: string[];
  round: number;
  /** Harcanan son jetondan kalan öneri turu */
  credits: number;
};
const statePath = (uid: string) => `watch_fit/${uid}`;

export async function readState(uid: string): Promise<WatchState> {
  const d = (await docGet(statePath(uid)).catch(() => null)) || {};
  return {
    taste: d.taste || null,
    marks: d.marks && typeof d.marks === "object" ? d.marks : {},
    markAt: d.markAt && typeof d.markAt === "object" ? d.markAt : {},
    shown: Array.isArray(d.shown) ? d.shown.map(String) : [],
    round: Number(d.round) || 0,
    credits: Math.max(0, Math.floor(Number(d.credits) || 0)),
  };
}
export async function writeState(uid: string, s: Partial<WatchState>) {
  await docCommit([{ type: "set", path: statePath(uid), data: { ...s, updatedAt: Date.now() } }]);
}

/* ------------------------------------------------------------------ jeton */

/** Bir jeton bu kadar öneri turu açar ("Bana öner" ya da "Başka öner" = 1 tur) */
export const WATCH_ROUNDS_PER_TOKEN = 10;
const taking = new Map<string, Promise<number>>();

/** Bir öneri turu düşer; tur kalmadıysa Ne oynasam jetonlarından biri harcanır. Dönen: kalan tur. */
export function takeRound(uid: string): Promise<number> {
  const prev = taking.get(uid) || Promise.resolve(0);
  const p = prev.catch(() => 0).then(() => takeOnce(uid));
  taking.set(uid, p);
  p.finally(() => taking.get(uid) === p && taking.delete(uid)).catch(() => {});
  return p;
}
async function takeOnce(uid: string): Promise<number> {
  for (let attempt = 1; ; attempt++) {
    const meta = await docGetMeta(statePath(uid));
    const have = Math.max(0, Math.floor(Number(meta?.data.credits) || 0));
    if (have <= 0) {
      // Önce jeton (hak yoksa burada 403), sonra turlar yazılır
      await spendWatchToken(uid);
      await docCommit([{ type: "set", path: statePath(uid), data: { credits: WATCH_ROUNDS_PER_TOKEN - 1, creditsAt: Date.now() }, mask: ["credits", "creditsAt"] }]);
      return WATCH_ROUNDS_PER_TOKEN - 1;
    }
    try {
      await docCommit([{ type: "set", path: statePath(uid), data: { credits: have - 1 }, mask: ["credits"], ifRev: meta!.rev }]);
      return have - 1;
    } catch (e) {
      if (attempt >= 5) throw e;
      await new Promise((r) => setTimeout(r, 50 * attempt));
    }
  }
}

/* ------------------------------------------------------------------ zevk */

type Src = { from: "mood" | "game" | "liked"; mood?: string; game?: string; title?: string; w: number };
/** w: toplam ağırlık · top: en çok katkı veren kaynak (gerekçe olur), tw: onun katkısı */
type Vec = Map<string, { w: number; top: Src | null; tw: number }>;
function add(v: Vec, k: string, w: number, src: Src) {
  const cur = v.get(k) || { w: 0, top: null, tw: 0 };
  cur.w += w;
  if (w > cur.tw) {
    cur.top = src;
    cur.tw = w;
  }
  v.set(k, cur);
}
function normalize(v: Vec, scale = 1) {
  const max = Math.max(1e-9, ...[...v.values()].map((x) => Math.abs(x.w)));
  for (const x of v.values()) {
    x.w = (x.w / max) * scale;
    x.tw = (x.tw / max) * scale;
  }
}
/** from'u scale ile çarpıp into'ya ekler */
function merge(into: Vec, from: Vec, scale: number) {
  for (const [k, x] of from) {
    const cur = into.get(k) || { w: 0, top: null, tw: 0 };
    cur.w += x.w * scale;
    if (x.top && x.tw * scale > cur.tw) {
      cur.top = x.top;
      cur.tw = x.tw * scale;
    }
    into.set(k, cur);
  }
}

const MAX_PLAYS = 60;
/** Oyunlardan zevk: her oyunun beğenisi × (süreye göre) ağırlık; en çok katkı veren oyun gerekçe olur */
export function gameProfile(plays: FitPlay[]): { G: Vec; K: Vec; names: { key: string; name: string }[]; used: number } {
  const G: Vec = new Map();
  const K: Vec = new Map();
  if (!plays.length) return { G, K, names: [], used: 0 };
  const like = likeScores(plays);
  const rows = plays
    .map((p, i) => ({ p, w: like[i]! * (0.5 + 0.5 * Math.min(1, Math.log1p(p.minutes / 60) / Math.log1p(100))) }))
    .sort((a, b) => b.w - a.w)
    .slice(0, MAX_PLAYS);
  for (const { p, w } of rows) {
    const src: Src = { from: "game", game: p.game.name, w };
    for (const key of tasteKeys(p.game)) {
      const pull = GAME_TO_WATCH[key];
      if (!pull) continue;
      for (const [g, x] of Object.entries(pull.g || {})) add(G, g, x! * w, src);
      for (const kw of pull.kw || []) add(K, kw, 0.6 * w, src);
    }
  }
  normalize(G);
  normalize(K);
  const names = plays.map((p) => ({ key: gameKey(p.game.name), name: p.game.name })).filter((x) => x.key.length >= 4);
  return { G, K, names, used: rows.length };
}

function moodProfile(moods: string[]): { G: Vec; K: Vec } {
  const G: Vec = new Map();
  const K: Vec = new Map();
  for (const key of moods) {
    const m = WATCH_MOODS.find((x) => x.key === key);
    if (!m) continue;
    const src: Src = { from: "mood", mood: m.key, w: 1 };
    for (const [g, w] of Object.entries(m.genres)) add(G, g, w!, src);
    for (const kw of m.kw || []) add(K, kw, 0.8, src);
  }
  normalize(G);
  normalize(K);
  return { G, K };
}

/** Sevdiği türler: ruh hali gibi ağırlık verir (gerekçe olarak gösterilmez) */
function favProfile(genres: WatchGenre[]): Vec {
  const G: Vec = new Map();
  for (const g of genres) add(G, g, 1, { from: "mood", w: 1 });
  return G;
}

/**
 * Sevdiği yapımlara benzerlik: tür örtüşmesi + TMDB anahtar kelimeleri + aynı dil/tür (film-dizi).
 * En çok benzediği yapım gerekçe olur ("X gibi").
 */
export function seedSimilarity(d: Pick<MediaDoc, "genres" | "kw" | "lang" | "kind">, seeds: Pick<MediaDoc, "genres" | "kw" | "lang" | "kind" | "title">[]) {
  let best = 0;
  let title: string | null = null;
  for (const s of seeds) {
    const gi = d.genres.filter((g) => s.genres.includes(g)).length;
    const gu = new Set([...d.genres, ...s.genres]).size || 1;
    const kwHit = d.kw.filter((w) => s.kw.includes(w)).length;
    const sim = 0.45 * (gi / gu) + 0.4 * Math.min(1, kwHit / 4) + 0.1 * (d.lang === s.lang ? 1 : 0) + 0.05 * (d.kind === s.kind ? 1 : 0);
    if (sim > best) {
      best = sim;
      title = s.title;
    }
  }
  return { sim: best, title };
}

function marksProfile(marks: Record<string, WatchMark>, cat: Map<string, MediaDoc>): { G: Vec; K: Vec; n: number } {
  const G: Vec = new Map();
  const K: Vec = new Map();
  let n = 0;
  for (const [k, m] of Object.entries(marks)) {
    const d = cat.get(k);
    if (!d || (m !== "like" && m !== "dislike" && m !== "seen")) continue;
    const s = m === "like" ? 1 : m === "seen" ? 0.25 : -0.8;
    const src: Src = { from: "liked", title: d.title, w: Math.abs(s) };
    for (const g of d.genres) add(G, g, s / Math.max(1, d.genres.length) * 2, src);
    for (const kw of d.kw.slice(0, 12)) add(K, kw, s * 0.3, src);
    n++;
  }
  if (n) {
    normalize(G, 0.7);
    normalize(K, 0.5);
  }
  return { G, K, n };
}

/* ------------------------------------------------------------------ puan */

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Oy sayısına göre düzeltilmiş puan (az oylu 9.0'lar öne fırlamasın) */
export function bayes(d: Pick<MediaDoc, "rating" | "votes" | "kind">) {
  const m = d.kind === "film" ? 800 : 300;
  const C = 6.6;
  return (d.votes / (d.votes + m)) * d.rating + (m / (d.votes + m)) * C;
}
export const quality = (d: MediaDoc) => clamp((bayes(d) - 5.8) / (8.3 - 5.8));
const fame = (d: MediaDoc) => clamp(Math.log10(Math.max(1, d.votes)) / Math.log10(d.kind === "film" ? 30_000 : 15_000));

function passes(d: MediaDoc, t: WatchTaste, nowYear: number) {
  if (t.kind !== "any" && d.kind !== t.kind) return false;
  if (t.local && !d.country.includes("TR")) return false;
  if (t.era === "new" && (d.year ?? 0) < nowYear - 5) return false;
  if (t.era === "classic" && (d.year ?? 9999) > 2005) return false;
  if (t.providers.length && !d.prov.some((p) => t.providers.includes(p))) return false;
  if (d.genres.includes("documentary") && !t.moods.includes("true")) return false;
  // Kategori kartları (Kore dizileri, anime…) kesin süzgeçtir: seçilenlerden en az birine uymalı
  const strict = WATCH_MOODS.filter((m) => m.only && t.moods.includes(m.key));
  if (strict.length && !strict.some((m) => matchesOnly(d, m.only!))) return false;
  const r = d.runtime;
  if (t.time === "short" && r && r > (d.kind === "film" ? 105 : 35)) return false;
  if (t.time === "evening" && r && (d.kind === "film" ? r < 80 || r > 165 : r > 65)) return false;
  if (t.time === "long" && (d.kind === "film" ? (r ?? 0) < 130 : (d.seasons ?? 0) < 2)) return false;
  return true;
}

/** Aynı tur için hep aynı, turdan tura değişen küçük oynama (Başka öner farklı sonuç versin) */
function jitter(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
}

const ADAPT_KW = "based on video game";
const PER_PAGE = 8;

export async function suggest(uid: string, taste: WatchTaste, more: boolean): Promise<{ result: WatchResult; state: WatchState }> {
  const [cat, state, collab] = await Promise.all([loadCatalog(), readState(uid), collabIndex()]);
  // Bütün üyelerden öğrenilen "bunu sevenler şunu da sevdi" sinyali
  const minePos = positives(state.marks, taste.seeds);
  let plays: FitPlay[] = [];
  if (taste.games) {
    // Kütüphane ilk kez okunuyorsa uzun sürebilir: beklemeden devam edilir, bir sonraki öneride hazırdır
    const lib = await Promise.race([fitLibrary(uid).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 8_000))]);
    plays = lib?.plays || [];
  }
  const game = gameProfile(plays);
  const mood = moodProfile(taste.moods);
  const mine = marksProfile(state.marks, cat);

  // Ruh hali seçildiyse o önde, oyunlar yardımcı
  const G: Vec = new Map();
  const K: Vec = new Map();
  const gameW = taste.moods.length ? 0.55 : 1;
  for (const [v, w] of [[mood.G, 1], [game.G, gameW], [mine.G, 1], [favProfile(taste.favGenres), 0.9]] as const) merge(G, v, w);
  // Sevdiği yapımlar: türleri ve anahtar kelimeleri zevke güçlü katılır, ayrıca her adaya doğrudan benzerlik bakılır
  const seedDocs = taste.seeds.map((k) => cat.get(k)).filter((d): d is MediaDoc => !!d);
  const seedSet = new Set(taste.seeds);
  if (seedDocs.length) {
    const sG: Vec = new Map();
    const sK: Vec = new Map();
    for (const d of seedDocs) {
      const src: Src = { from: "liked", title: d.title, w: 1 };
      for (const g of d.genres) add(sG, g, 2 / Math.max(1, d.genres.length), src);
      for (const w of d.kw.slice(0, 15)) add(sK, w, 0.5, src);
    }
    normalize(sG);
    normalize(sK, 0.8);
    merge(G, sG, 1.1);
    merge(K, sK, 1);
  }
  for (const [v, w] of [[mood.K, 1], [game.K, gameW], [mine.K, 1]] as const) merge(K, v, w);
  const gMax = Math.max(1e-9, ...[...G.values()].map((x) => x.w));
  const empty = !G.size;

  const round = more ? state.round + 1 : state.round;
  const recent = new Set(state.shown.slice(-48));
  const nowYear = new Date().getFullYear();
  type Cand = { k: string; d: MediaDoc; s: number; aff: number; adapt: string | null; famePart: number; q: number; f: number; like: string | null; rel: number; kwS: number; crowd: string | null };
  const cands: Cand[] = [];
  for (const [k, d] of cat) {
    if (state.marks[k] || seedSet.has(k)) continue;
    if (!passes(d, taste, nowYear)) continue;
    const gs = d.genres.map((g) => (G.get(g)?.w ?? 0) / gMax).sort((a, b) => b - a);
    const pos = gs.filter((x) => x > 0);
    const neg = Math.min(0, ...gs);
    const aff = empty ? 0.5 : clamp((pos.length ? (pos[0]! + (pos[1] ?? pos[0]!) * 0.6) / 1.6 : 0) + neg * 0.9, -1, 1);
    let kw = 0;
    for (const w of d.kw) kw += K.get(w)?.w ?? 0;
    kw = clamp(kw, -1, 1);
    const q = quality(d);
    const f = fame(d);
    let adapt: string | null = null;
    if (d.kw.includes(ADAPT_KW) && game.names.length) {
      const keys = [gameKey(d.title), gameKey(d.titleEn), gameKey(d.orig)].filter((x) => x.length >= 4);
      adapt = game.names.find((g) => keys.some((t) => g.key === t || g.key.startsWith(t) || t.startsWith(g.key)))?.name ?? null;
    }
    const famePart = 0.12 * (taste.gems ? (1 - f) * q : f);
    let s = 0.48 * aff + 0.12 * kw + 0.28 * q + famePart;
    let like: string | null = null;
    // Zevke yakınlık: sevdiği yapım verildiyse ona benzerlik, yoksa tür uyumu
    let rel = aff;
    if (seedDocs.length) {
      const sim = seedSimilarity(d, seedDocs);
      rel = sim.sim;
      s = 0.3 * aff + 0.08 * kw + 0.34 * sim.sim + 0.18 * q + famePart * 0.85;
      if (sim.sim >= 0.45) like = sim.title;
    }
    // Topluluk: bu üyenin sevdiklerini sevenler bunu da sevdiyse
    let crowd: string | null = null;
    if (minePos.size && collab.users >= 2) {
      const cf = collabScore(collab, minePos, k);
      if (cf.s > 0) {
        s += 0.16 * cf.s;
        rel = Math.max(rel, Math.min(1, rel + 0.3 * cf.s));
        if (cf.s >= 0.2 && cf.via) crowd = cat.get(cf.via)?.title ?? null;
      }
    }
    if (taste.gems && d.votes < 150) s -= 0.2;
    if (adapt) s += 0.35;
    else if (plays.length && d.kw.includes(ADAPT_KW)) s += 0.03;
    if (recent.has(k)) s -= more ? 0.3 : 0.08;
    s += 0.05 * jitter(`${uid}:${round}:${k}`);
    cands.push({ k, d, s, aff, adapt, famePart, q, f, like, rel, kwS: kw, crowd });
  }
  cands.sort((a, b) => b.s - a.s);

  // Çeşitlilik: aynı seriden bir film, aynı ana türe hafif ceza, film-dizi karışık
  const pool = cands.slice(0, 250);
  const picked: Cand[] = [];
  const colls = new Set<number>();
  while (picked.length < PER_PAGE && pool.length) {
    let best = -1;
    let bestS = -Infinity;
    for (let i = 0; i < pool.length; i++) {
      const c = pool[i]!;
      if (c.d.coll && colls.has(c.d.coll)) continue;
      const same = picked.filter((p) => p.d.genres[0] === c.d.genres[0]).length;
      const kindSame = taste.kind === "any" ? picked.filter((p) => p.d.kind === c.d.kind).length : 0;
      const s = c.s - 0.05 * same - (kindSame >= 5 ? 0.06 : 0);
      if (s > bestS) {
        bestS = s;
        best = i;
      }
    }
    if (best < 0) break;
    const [c] = pool.splice(best, 1);
    picked.push(c!);
    if (c!.d.coll) colls.add(c!.d.coll);
  }

  const ov = await overviews(picked.map((c) => c.k)).catch(() => new Map<string, { tr: string; en: string }>());
  // Uyum yüzdesi: en iyi aday (uyarlama bonusu hariç) ~%96; gerisi ona oranla. Zevk verisi azsa tavan düşer
  const base = (c: Cand) => c.s - (c.adapt ? 0.35 : 0);
  const best = Math.max(1e-6, ...cands.slice(0, 50).map(base));
  const ceil = empty ? 82 : 96;
  const pct = (c: Cand) => Math.round(Math.min(99, Math.max(50, ceil * Math.pow(Math.max(0, base(c)) / best, 1.6) + (c.adapt ? 3 : 0))));
  // Çeşitlilikle seçildi; gösterimde uyuma göre sıralanır
  picked.sort((a, b) => pct(b) - pct(a));
  const reasons = (c: Cand) => {
    // "X gibi" yalnızca gerçekten benzeyen yapımda; tür örtüşmesinden gelen genel "beğendiğin" gerekçesi düşer
    const r = reasonsFor(c.d, c.adapt, G, K, taste).filter((x) => x.k !== "liked" || !seedSet.size || x.title === c.like);
    // Sevdiği yapıma çok benziyorsa gerekçe o olsun
    if (c.like && !r.some((x) => x.k === "liked" && x.title === c.like)) r.unshift({ k: "liked", title: c.like });
    if (c.crowd && c.crowd !== c.like) r.splice(c.like ? 1 : 0, 0, { k: "crowd", title: c.crowd });
    return r.slice(0, 3);
  };
  const items: WatchCard[] = picked.map((c) => toCard(c.k, c.d, ov.get(c.k), null, {
    match: pct(c),
    reasons: reasons(c),
  }));

  // Tozlu raflardan: az bilinen (ünü düşük) ama çok iyi olanlar; ana listeden ayrı, en fazla 6
  const pickedKeys = new Set(picked.map((c) => c.k));
  const gemPool = cands
    // Cevher de zevke uymalı: kalite tek başına yetmez
    .filter((c) => !pickedKeys.has(c.k) && c.f < 0.7 && c.q >= 0.55 && c.d.votes >= 40 && c.rel >= (seedSet.size ? 0.4 : 0.45))
    .map((c) => ({ c, g: 0.5 * c.rel + 0.32 * c.q + 0.12 * c.kwS + 0.06 * jitter(`${uid}:${round}:g:${c.k}`) }))
    .sort((a, b) => b.g - a.g)
    .slice(0, 60);
  const gemPicked: Cand[] = [];
  const gemColls = new Set<number>(colls);
  for (const { c } of gemPool) {
    if (gemPicked.length >= 6) break;
    if (c.d.coll && gemColls.has(c.d.coll)) continue;
    if (gemPicked.filter((p) => p.d.genres[0] === c.d.genres[0]).length >= 2) continue;
    gemPicked.push(c);
    if (c.d.coll) gemColls.add(c.d.coll);
  }
  const gov = gemPicked.length ? await overviews(gemPicked.map((c) => c.k)).catch(() => new Map<string, { tr: string; en: string }>()) : new Map<string, { tr: string; en: string }>();
  const gems: WatchCard[] = gemPicked.map((c) => {
    const r = reasons(c).filter((x) => x.k !== "gem");
    return toCard(c.k, c.d, gov.get(c.k), null, { match: pct(c), reasons: [{ k: "gem" as const }, ...r].slice(0, 3) });
  });

  const profile = [...G.entries()]
    .filter(([, x]) => x.w > 0)
    .sort((a, b) => b[1].w - a[1].w)
    .slice(0, 6)
    .map(([g, x]) => ({ genre: g as WatchGenre, w: Math.round((x.w / gMax) * 100) / 100, from: x.top?.from || "mood", ...(x.top?.game ? { game: x.top.game } : {}) }));

  const all = [...items, ...gems];
  const shown = [...state.shown.filter((k) => !all.some((i) => i.key === k)), ...all.map((i) => i.key)].slice(-120);
  const next: WatchState = { ...state, taste, shown, round };
  await writeState(uid, { taste, shown, round }).catch(() => {});
  return { result: { items, gems, profile, games: game.used }, state: next };
}

function reasonsFor(d: MediaDoc, adapt: string | null, G: Vec, K: Vec, t: WatchTaste): WatchReason[] {
  const out: WatchReason[] = [];
  if (adapt) out.push({ k: "adapt", game: adapt });
  const g = [...d.genres].sort((a, b) => (G.get(b)?.w ?? 0) - (G.get(a)?.w ?? 0))[0];
  const top = g ? G.get(g)?.top : null;
  if (g && top && (G.get(g)?.w ?? 0) > 0) {
    if (top.from === "mood" && top.mood) out.push({ k: "mood", mood: top.mood, genre: g });
    else if (top.from === "game" && top.game && !adapt) out.push({ k: "game", game: top.game, genre: g, kw: null });
    else if (top.from === "liked" && top.title) out.push({ k: "liked", title: top.title });
  }
  if (out.length < 2 && !adapt) {
    const kw = d.kw.map((w) => ({ w, x: K.get(w) })).filter((x) => x.x && x.x.w > 0.2 && x.x.top?.from === "game").sort((a, b) => b.x!.w - a.x!.w)[0];
    if (kw?.x?.top?.game && !out.some((r) => r.k === "game")) out.push({ k: "game", game: kw.x.top.game, genre: null, kw: kw.w });
  }
  if (bayes(d) >= 7.3) out.push({ k: "rating", rating: d.rating, votes: d.votes });
  if (t.gems && d.votes < 5000) out.push({ k: "gem" });
  const prov = t.providers.length ? d.prov.find((p) => t.providers.includes(p)) : null;
  if (prov) out.push({ k: "provider", id: prov });
  if (t.time !== "any" && d.kind === "film" && d.runtime) out.push({ k: "time", minutes: d.runtime });
  return out.slice(0, 3);
}

export function toCard(
  key: string,
  d: MediaDoc,
  ov: { tr: string; en: string } | undefined,
  mark: WatchMark | null,
  extra: { match: number; reasons: WatchReason[] } = { match: 0, reasons: [] }
): WatchCard {
  return {
    key,
    kind: d.kind,
    title: d.title,
    titleEn: d.titleEn,
    orig: d.orig,
    year: d.year,
    genres: d.genres,
    rating: d.rating,
    votes: d.votes,
    runtime: d.runtime,
    seasons: d.seasons,
    poster: d.poster,
    backdrop: d.backdrop,
    overview: ov?.tr || "",
    overviewEn: ov?.en || "",
    providers: d.prov,
    match: extra.match,
    reasons: extra.reasons,
    mark,
  };
}
