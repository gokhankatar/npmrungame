/**
 * GET /api/watch-fit/home — Ne izlesem vitrini: haftanın trendleri (büyük banner) ve platformlara yeni gelenler (şerit).
 * Kendi kataloğumuzdan; üyenin "ilgilenmiyorum / beğenmedim / izledim" dedikleri çıkarılır, platform seçtiyse yeniler ona göre süzülür.
 */
import type { MediaDoc, WatchCard } from "~/utils/watch/watchFit";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { loadCatalog, overviews, trendKeys } from "../../utils/modules/watch/mediaCatalog";
import { bayes, readState, toCard } from "../../utils/modules/watch/watchFitEngine";

const TREND = 6;
const FRESH = 16;

export default defineEventHandler(async (event): Promise<{ trending: WatchCard[]; fresh: WatchCard[] }> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:home:${uid}`, 60, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const [cat, state, trend] = await Promise.all([loadCatalog(), readState(uid), trendKeys()]);
  const hidden = (k: string) => ["skip", "dislike", "seen", "like"].includes(state.marks[k] || "");

  const trending = trend.filter((k) => cat.has(k) && !hidden(k) && cat.get(k)!.backdrop && cat.get(k)!.rating >= 6).slice(0, TREND);

  const year = new Date().getFullYear();
  const mine = state.taste?.providers || [];
  const freshRows: [string, MediaDoc][] = [];
  for (const [k, d] of cat) {
    if (hidden(k) || !d.prov.length || (d.year ?? 0) < year - 1 || d.votes < 40 || bayes(d) < 6.2) continue;
    if (mine.length && !d.prov.some((p) => mine.includes(p))) continue;
    if (trending.includes(k)) continue;
    freshRows.push([k, d]);
  }
  freshRows.sort((a, b) => b[1].pop - a[1].pop);
  const fresh = freshRows.slice(0, FRESH).map(([k]) => k);

  const ov = await overviews(trending).catch(() => new Map<string, { tr: string; en: string }>());
  const card = (k: string) => toCard(k, cat.get(k)!, ov.get(k), state.marks[k] || null);
  return { trending: trending.map(card), fresh: fresh.map(card) };
});
