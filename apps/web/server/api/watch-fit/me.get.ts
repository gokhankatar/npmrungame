/**
 * GET /api/watch-fit/me — Ne izlesem: katalog durumu, son anket, izleme listesi ve platformlar.
 */
import { WATCH_MOODS, cleanTaste, matchesOnly, posterUrl, type MediaDoc, type WatchGenre, type WatchMe } from "~/utils/watch/watchFit";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { catalogStats, loadCatalog, overviews, watchProviders } from "../../utils/modules/watch/mediaCatalog";
import { readState, toCard, WATCH_ROUNDS_PER_TOKEN } from "../../utils/modules/watch/watchFitEngine";
import { fitMe } from "../../utils/modules/play-fit/playFitQuota";

/**
 * Ruh hali kartlarına görsel: o ruh halinin en ağır türü ana tür olan, çok oylu yapımlardan biri.
 * Her gün değişir, kartlar aynı görseli paylaşmaz.
 */
/**
 * Tür kartlarına görsel: çok oylu bir film, bir dizi ve "fark etmez" için bir tane daha; her gün değişir.
 * Vakit (t_*) ve dönem (e_*) kartları da buradan beslenir: kısa / akşamlık / uzun soluklu, son 5 yıl / klasikler.
 */
function kindArt(cat: Map<string, MediaDoc>): Record<string, string> {
  const day = Math.floor(Date.now() / 86_400_000);
  const top = (kind: "film" | "series") =>
    [...cat.values()].filter((d) => d.kind === kind && d.backdrop && d.votes >= 3000 && !d.genres.includes("animation")).sort((a, b) => b.votes - a.votes).slice(0, 30);
  const films = top("film");
  const series = top("series");
  const pick = (arr: MediaDoc[], n: number) => arr.length ? arr[(day + n) % arr.length]!.backdrop! : "";
  const out: Record<string, string> = { film: pick(films, 0), series: pick(series, 0), any: pick(films, 7) };
  const used = new Set(Object.values(out));
  const year = new Date().getFullYear();
  const pool = [...cat.values()].filter((d) => d.backdrop && d.votes >= 1500 && !d.genres.includes("animation")).sort((a, b) => b.votes - a.votes);
  const rules: [string, (d: MediaDoc) => boolean][] = [
    ["t_short", (d) => d.kind === "series" ? (d.runtime ?? 99) <= 30 : (d.runtime ?? 999) <= 95],
    ["t_evening", (d) => d.kind === "film" && (d.runtime ?? 0) >= 100 && (d.runtime ?? 0) <= 135],
    ["t_long", (d) => d.kind === "series" ? (d.seasons ?? 0) >= 5 : (d.runtime ?? 0) >= 165],
    ["t_any", (d) => d.kind === "series"],
    ["e_new", (d) => (d.year ?? 0) >= year - 5],
    ["e_classic", (d) => (d.year ?? 9999) <= 1995],
    ["e_any", (d) => (d.year ?? 0) > 1995 && (d.year ?? 0) < year - 5],
  ];
  for (const [i, [key, ok]] of rules.entries()) {
    const list = pool.filter((d) => ok(d) && !used.has(d.backdrop!)).slice(0, 25);
    const d = list[(day + i * 3) % Math.max(1, list.length)];
    if (d?.backdrop) {
      out[key] = d.backdrop;
      used.add(d.backdrop);
    }
  }
  return out;
}

function moodArt(cat: Map<string, MediaDoc>): Record<string, string> {
  const day = Math.floor(Date.now() / 86_400_000);
  const used = new Set<string>();
  const out: Record<string, string> = {};
  const withArt = [...cat.values()].filter((d) => d.backdrop).sort((a, b) => b.votes - a.votes);
  const all = withArt.filter((d) => d.votes >= 500);
  // Kore dizisi, anime gibi kategorilerde 500 oy çok; daha az oylulara da bakılır
  const niche = withArt.filter((d) => d.votes >= 60);
  for (const [i, m] of WATCH_MOODS.entries()) {
    const top = Object.entries(m.genres).sort((a, b) => b[1]! - a[1]!)[0]?.[0] as WatchGenre | undefined;
    if (!top) continue;
    // Kategori kartında (Kore dizileri, anime…) görsel o kategoriden gelir
    const fits = (d: MediaDoc) =>
      m.only ? matchesOnly(d, m.only) && (!m.kinds || m.kinds.includes(d.kind)) : d.genres[0] === top;
    const pool = (m.only ? niche : all).filter((d) => fits(d) && !used.has(d.backdrop!)).slice(0, 12);
    const pick = pool[(day + i) % Math.max(1, pool.length)];
    if (pick?.backdrop) {
      out[m.key] = pick.backdrop;
      used.add(pick.backdrop);
    }
  }
  return out;
}

export default defineEventHandler(async (event): Promise<WatchMe> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:me:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const [state, cat, catalog, providers, fit] = await Promise.all([readState(uid), loadCatalog(), catalogStats(), watchProviders(), fitMe(uid).catch(() => null)]);
  const listKeys = Object.entries(state.marks)
    .filter(([, m]) => m === "list")
    .sort((a, b) => (state.markAt[b[0]] || 0) - (state.markAt[a[0]] || 0))
    .map(([k]) => k)
    .filter((k) => cat.has(k))
    .slice(0, 60);
  const ov = await overviews(listKeys).catch(() => new Map<string, { tr: string; en: string }>());
  const counts = { seen: 0, like: 0, dislike: 0, list: 0 };
  for (const m of Object.values(state.marks)) if (m in counts) counts[m as keyof typeof counts]++;
  // Yalnızca katalogda en az bir yapımı olan platformlar
  const used = new Set<number>();
  for (const d of cat.values()) for (const p of d.prov) used.add(p);
  return {
    catalog,
    taste: state.taste,
    list: listKeys.map((k) => toCard(k, cat.get(k)!, ov.get(k), "list")),
    counts,
    providers: providers.filter((p) => used.has(p.id)).slice(0, 24),
    moodArt: moodArt(cat),
    kindArt: kindArt(cat),
    seedHits: cleanTaste(state.taste).seeds
      .map((k) => [k, cat.get(k)] as const)
      .filter(([, d]) => !!d)
      .map(([k, d]) => ({ key: k, kind: d!.kind, title: d!.title, year: d!.year, poster: posterUrl(d!.poster, "w92") })),
    quota: { rounds: state.credits, perToken: WATCH_ROUNDS_PER_TOKEN, tokens: fit?.left ?? 0, renewAt: fit?.renewAt ?? null },
  };
});
