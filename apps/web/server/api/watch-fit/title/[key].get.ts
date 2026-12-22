/**
 * GET /api/watch-fit/title/{m123|t456} — film / dizi detay sayfası.
 * Temel bilgi kendi kataloğumuzdan; oyuncu, fragman ve öneriler ilk açılışta TMDB'den bir kez alınıp saklanır.
 */
import type { MediaDoc, WatchTitle } from "~/utils/watch/watchFit";
import { requireUser } from "../../../utils/modules/auth/session";
import { rateLimit } from "../../../utils/modules/connector/companionHttp";
import { loadCatalog, overviews, watchProviders } from "../../../utils/modules/watch/mediaCatalog";
import { mediaExtra } from "../../../utils/modules/watch/mediaExtra";
import { bayes, readState, toCard } from "../../../utils/modules/watch/watchFitEngine";

export default defineEventHandler(async (event): Promise<WatchTitle> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:title:${uid}`, 60, 60_000);
  const key = String(getRouterParam(event, "key") || "");
  if (!/^[mt]\d{1,9}$/.test(key)) throw createError({ statusCode: 400, statusMessage: "bad_key" });
  const [cat, state] = await Promise.all([loadCatalog(), readState(uid)]);
  const d = cat.get(key);
  if (!d || d.skip) throw createError({ statusCode: 404, statusMessage: "not_found" });

  const extra = await mediaExtra(key, d.kind, Number(key.slice(1)));
  const usable = (k: string) => k !== key && !!cat.get(k) && !cat.get(k)!.skip && !!cat.get(k)!.poster;
  const sim = [...new Set((extra?.recs || []).filter(usable))].slice(0, 12);
  if (sim.length < 8) {
    // TMDB önerisi azsa: aynı ana türden, ortak türü çok olan, beğenilmiş yapımlar
    const g = new Set(d.genres);
    const pool = [...cat.entries()]
      .filter(([k, x]) => usable(k) && !sim.includes(k) && x.genres[0] === d.genres[0] && x.votes >= 200)
      .map(([k, x]) => [k, x.genres.filter((y) => g.has(y)).length * 2 + bayes(x)] as [string, number])
      .sort((a, b) => b[1] - a[1]);
    for (const [k] of pool) {
      if (sim.length >= 12) break;
      sim.push(k);
    }
  }
  const [ov, allProv] = await Promise.all([
    overviews([key, ...sim]).catch(() => new Map<string, { tr: string; en: string }>()),
    watchProviders().catch(() => []),
  ]);
  const provIds = new Set([d, ...sim.map((k) => cat.get(k)!)].flatMap((x) => x.prov));
  const card = (k: string, x: MediaDoc) => toCard(k, x, ov.get(k), state.marks[k] ?? null);
  setHeader(event, "Cache-Control", "private, no-store");
  return {
    card: card(key, d),
    country: (Array.isArray(d.country) ? d.country : String(d.country || "").split(",")).map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z]{2}$/.test(x)).slice(0, 3),
    tagline: extra?.tagline || "",
    status: extra?.status || "",
    cast: extra?.cast || [],
    crew: extra?.crew || [],
    trailer: extra?.trailer || null,
    similar: sim.map((k) => card(k, cat.get(k)!)),
    providers: allProv.filter((p) => provIds.has(p.id)),
  };
});
