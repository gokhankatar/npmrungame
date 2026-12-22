/**
 * Yeni çıkan yapımlara kendiliğinden quiz: worker günde 3 kez çağırır, her çağrıda sırayla bir film, bir dizi ya da bir oyun.
 *
 * - Film / dizi: kendi TMDB kataloğumuzdaki gündemdekiler ve son iki yılın popülerleri. Wikipedia sayfası bulunur
 *   (quiz numarası = taban + sayfa no, elle seçilmiş listeyle aynı düzen); `quiz_media_extra/{numara}` ad ve afişi tutar.
 * - Oyun: Steam'in yeni çıkanlar ve çok satanlar listesinden, quize uygun (tek oyunculu, hikâyeli) olan.
 * - Daha önce sorusu üretilmiş ya da denenmiş olan atlanır (`quiz_discover/state`). Sorular site sahibinin onayını bekler.
 * - Maliyet: çağrı başına en fazla bir yapay zekâ isteği (en ucuz Gemini modeli).
 */
import { QUIZ_MEDIA, quizKind, quizMediaById, quizMediaId } from "~/utils/quiz/quizMedia";
import { docCommit, docGet, docList } from "../../infra/docStore";
import { apiFetch } from "../../integrations/api/apiClient";
import { steamHeaderUrl } from "../../integrations/steam/steamApi";
import { loadCatalog, trendKeys } from "../watch/mediaCatalog";
import { cleanName, storeInfo } from "./quizTargets";

const STATE = "quiz_discover/state";
const EXTRA = "quiz_media_extra";
const TURNS = ["film", "series", "game"] as const;
type Turn = (typeof TURNS)[number];
/** Bir çağrıda en fazla bu kadar aday denenir (Wikipedia / Steam istekleri) */
const TRIES = 8;
/** Denenen aday bu süre boyunca tekrar denenmez */
const RETRY_MS = 30 * 86_400_000;
const UA = "npmrungame-quiz/1.0 (https://www.npmrungame.com)";

export type ExtraMedia = { name: string; nameEn: string; poster: string; kind: "film" | "series"; tmdb: string; at: number };

/* ------------------------------------------------------------------ kendiliğinden eklenen film ve diziler */

let extraMem: { at: number; map: Map<number, ExtraMedia> } | null = null;
export async function extraMedia(): Promise<Map<number, ExtraMedia>> {
  if (extraMem && Date.now() - extraMem.at < 10 * 60_000) return extraMem.map;
  const rows = await docList(EXTRA).catch(() => []);
  const map = new Map(rows.map((r) => [Number(r.id), r.data as ExtraMedia]));
  extraMem = { at: Date.now(), map };
  return map;
}

/** Elle seçilmiş listede ya da kendiliğinden eklenenlerde var mı */
export async function knownMedia(appId: number) {
  return !!quizMediaById(appId) || (await extraMedia()).has(appId);
}

/* ------------------------------------------------------------------ Wikipedia */

const norm = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

async function wiki<T>(params: Record<string, string>): Promise<T> {
  const q = new URLSearchParams({ format: "json", formatversion: "2", ...params });
  return (await $fetch(`https://en.wikipedia.org/w/api.php?${q}`, { headers: { "User-Agent": UA }, timeout: 8_000, retry: 0 })) as T;
}

/** Yapımın kendi sayfası: ad birebir tutmalı, parantez varsa "film" / "TV series" olmalı */
export async function findWikiPage(title: string, year: number | null, kind: "film" | "series"): Promise<{ pageId: number; title: string } | null> {
  const word = kind === "film" ? "film" : "TV series";
  const r = await wiki<{ query?: { search?: { title: string; pageid: number; wordcount?: number }[] } }>({
    action: "query",
    list: "search",
    srsearch: `${title} ${year ?? ""} ${word}`,
    srlimit: "8",
  });
  const want = norm(title);
  for (const hit of r.query?.search ?? []) {
    const paren = /\(([^)]*)\)\s*$/.exec(hit.title)?.[1] || "";
    const main = hit.title.replace(/\s*\([^)]*\)\s*$/, "");
    if (norm(main) !== want) continue;
    if (paren && !(kind === "film" ? /\bfilm\b/i : /\b(tv series|miniseries|series)\b/i).test(paren)) continue;
    if ((hit.wordcount ?? 0) < 400) continue;
    return { pageId: hit.pageid, title: hit.title };
  }
  return null;
}

/* ------------------------------------------------------------------ adaylar */

type Candidate = { key: string; appId: number; name: string; nameEn?: string; header: string; year?: number | null; extra?: ExtraMedia };

async function mediaCandidates(kind: "film" | "series", skip: (key: string, appId?: number) => boolean): Promise<Candidate[]> {
  const cat = await loadCatalog();
  const thisYear = new Date().getFullYear();
  const trend = (await trendKeys()).map((k) => cat.get(k)).filter(Boolean);
  const recent = [...cat.values()]
    .filter((d) => (d.year ?? 0) >= thisYear - 1 && d.votes >= 300)
    .sort((a, b) => b.pop - a.pop)
    .slice(0, 60);
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const d of [...trend, ...recent]) {
    if (!d || d.kind !== kind || !d.poster) continue;
    const key = `${kind === "film" ? "m" : "t"}${d.tmdb}`;
    if (seen.has(key) || skip(key)) continue;
    seen.add(key);
    if (out.length >= TRIES) break;
    out.push({
      key,
      appId: 0,
      name: d.title,
      nameEn: d.titleEn || d.title,
      header: `https://image.tmdb.org/t/p/w342${d.poster}`,
      // yıl, Wikipedia aramasında aynı adlı yapımları ayırmak için
      year: d.year,
      extra: { name: d.title, nameEn: d.titleEn || d.title, poster: `https://image.tmdb.org/t/p/w342${d.poster}`, kind, tmdb: key, at: Date.now() },
    });
  }
  return out;
}

async function gameCandidates(skip: (key: string, appId?: number) => boolean): Promise<Candidate[]> {
  const r = await $fetch<Record<string, { items?: { id: number; name?: string }[] }>>("https://store.steampowered.com/api/featuredcategories", {
    query: { l: "english", cc: "tr" },
    timeout: 8_000,
    retry: 0,
  });
  const ids = [...new Set([...(r?.new_releases?.items || []), ...(r?.top_sellers?.items || [])].map((i) => Number(i.id)).filter((id) => id > 0))];
  const out: Candidate[] = [];
  for (const appId of ids) {
    const key = `g${appId}`;
    if (skip(key, appId)) continue;
    if (out.length >= TRIES) break;
    out.push({ key, appId, name: "", header: steamHeaderUrl(appId) });
  }
  return out;
}

/* ------------------------------------------------------------------ tur */

type State = { turn?: number; tried?: Record<string, number> };
type GenerateResult = { ok: boolean; skipped?: string; game?: string; added?: number; error?: string };

export async function runQuizDiscover(): Promise<{ turn: Turn; picked?: string; result?: GenerateResult; reason?: string }> {
  const state = ((await docGet(STATE).catch(() => null)) || {}) as State;
  const turnNo = (Number(state.turn) || 0) % TURNS.length;
  const turn = TURNS[turnNo]!;
  const now = Date.now();
  const tried: Record<string, number> = Object.fromEntries(Object.entries(state.tried || {}).filter(([, at]) => now - Number(at) < RETRY_MS));
  const known = new Set<number>([...(await apiFetch<{ appIds: number[] }>("/internal/quiz/known")).appIds, ...QUIZ_MEDIA.map((m) => m.id)]);
  const skip = (key: string, appId?: number) => key in tried || (appId != null && known.has(appId));

  const save = (extra: Record<string, unknown> = {}) =>
    docCommit([{ type: "set", path: STATE, data: { turn: turnNo + 1, tried, updatedAtMs: Date.now(), ...extra } }]);

  let picked: Candidate | null = null;
  if (turn === "game") {
    for (const c of await gameCandidates(skip).catch(() => [])) {
      tried[c.key] = now;
      const info = await storeInfo(c.appId);
      if (info?.ok && info.name && info.year >= new Date().getFullYear() - 1) {
        picked = { ...c, name: cleanName(info.name) };
        break;
      }
    }
  } else {
    for (const c of await mediaCandidates(turn, skip).catch(() => [])) {
      tried[c.key] = now;
      const page = await findWikiPage(c.nameEn || c.name, c.year ?? null, turn).catch(() => null);
      if (!page) continue;
      const appId = quizMediaId(turn, page.pageId);
      if (known.has(appId) || quizKind(appId) !== turn) continue;
      picked = { ...c, appId };
      break;
    }
  }
  if (!picked) {
    await save();
    return { turn, reason: "no_candidate" };
  }

  // Ad ve afiş, sorular onay beklerken de yönetim sayfasında görünsün diye önce yazılır
  if (picked.extra) {
    await docCommit([{ type: "set", path: `${EXTRA}/${picked.appId}`, data: picked.extra }]);
    extraMem = null;
  }
  await save();
  const result = await apiFetch<GenerateResult>(`/internal/quiz/generate/${picked.appId}`, {
    method: "POST",
    body: { name: picked.nameEn || picked.name, header: picked.header },
    timeout: 80_000,
  }).catch((e) => ({ ok: false, error: String(e?.statusMessage || e?.message || e) }));
  return { turn, picked: `${picked.name} (${picked.appId})`, result };
}
