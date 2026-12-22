/**
 * GET /api/watch-fit/me — Ne izlesem: katalog durumu, son anket, izleme listesi ve platformlar.
 */
import { WATCH_MOODS, type MediaDoc, type WatchGenre, type WatchMe } from "~/utils/watch/watchFit";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { catalogStats, loadCatalog, overviews, watchProviders } from "../../utils/modules/watch/mediaCatalog";
import { readState, toCard, WATCH_ROUNDS_PER_TOKEN } from "../../utils/modules/watch/watchFitEngine";
import { fitMe } from "../../utils/modules/play-fit/playFitQuota";

/**
 * Ruh hali kartlarına görsel: o ruh halinin en ağır türü ana tür olan, çok oylu yapımlardan biri.
 * Her gün değişir, kartlar aynı görseli paylaşmaz.
 */
function moodArt(cat: Map<string, MediaDoc>): Record<string, string> {
  const day = Math.floor(Date.now() / 86_400_000);
  const used = new Set<string>();
  const out: Record<string, string> = {};
  const all = [...cat.values()].filter((d) => d.backdrop && d.votes >= 500).sort((a, b) => b.votes - a.votes);
  for (const [i, m] of WATCH_MOODS.entries()) {
    const top = Object.entries(m.genres).sort((a, b) => b[1]! - a[1]!)[0]?.[0] as WatchGenre | undefined;
    if (!top) continue;
    const pool = all.filter((d) => d.genres[0] === top && !used.has(d.backdrop!)).slice(0, 12);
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
    quota: { rounds: state.credits, perToken: WATCH_ROUNDS_PER_TOKEN, tokens: fit?.left ?? 0, renewAt: fit?.renewAt ?? null },
  };
});
