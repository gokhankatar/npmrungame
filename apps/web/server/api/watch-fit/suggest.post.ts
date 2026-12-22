/**
 * POST /api/watch-fit/suggest { taste, more? } — Ne izlesem önerileri (kendi kataloğumuzdan, dışarıya gitmez).
 * more: "Başka öner" (az önce gösterilenler geri plana itilir).
 * Her istek bir öneri turu düşer; tur bitince Ne oynasam jetonlarından biri harcanır (403 no_rights: jeton yok).
 */
import { cleanTaste, GENRE_NAME, WATCH_MOODS, type WatchResult, type WatchTaste } from "~/utils/watch/watchFit";
import { logAnalysis } from "../../utils/modules/analysis/analysisLog";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { catalogStats, loadCatalog } from "../../utils/modules/watch/mediaCatalog";
import { suggest, takeRound } from "../../utils/modules/watch/watchFitEngine";
import { fitMe } from "../../utils/modules/play-fit/playFitQuota";

export default defineEventHandler(async (event): Promise<WatchResult> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:suggest:${uid}`, 30, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event).catch(() => ({}))) || {};
  const stats = await catalogStats();
  if (!stats.films && !stats.series) throw createError({ statusCode: 503, statusMessage: "catalog_empty" });
  const rounds = await takeRound(uid);
  const taste = cleanTaste(body.taste);
  const more = body.more === true;
  const { result } = await suggest(uid, taste, more);
  void logWatch(uid, taste, more, result);
  const fit = await fitMe(uid).catch(() => null);
  return { ...result, rounds, tokens: fit?.left ?? 0 };
});

/** Owner'ın "Analiz kayıtları" için: seçimler ve çıkan öneriler */
async function logWatch(uid: string, t: WatchTaste, more: boolean, r: WatchResult) {
  const cat = await loadCatalog().catch(() => null);
  const kind = t.kind === "film" ? "Film" : t.kind === "series" ? "Dizi" : "Film / dizi";
  const moods = t.moods.map((k) => WATCH_MOODS.find((m) => m.key === k)?.name || k);
  const TIME = { any: "", short: "Kısa", evening: "Akşamlık", long: "Uzun soluklu" } as const;
  const ERA = { any: "", new: "Son 5 yıl", classic: "Klasikler" } as const;
  const detail = [
    ...(more ? ["Başka öner"] : []),
    ...moods.map((m) => `Ruh hali: ${m}`),
    ...t.favGenres.map((g) => `Sevdiği tür: ${GENRE_NAME[g]?.[0] || g}`),
    ...t.seeds.map((k) => `Sevdiği: ${cat?.get(k)?.title || k}`),
    TIME[t.time],
    ERA[t.era],
    t.local ? "Yerli yapım" : "",
    t.gems ? "Az bilinenler" : "",
    t.games ? "Oyunlarından zevk" : "",
    t.providers.length ? `${t.providers.length} platform` : "",
  ].filter(Boolean);
  await logAnalysis({
    uid,
    type: "watch",
    title: [kind, ...moods].join(" · "),
    detail,
    results: [
      ...r.items.map((c) => ({ t: c.title, m: c.match })),
      ...(r.gems || []).map((c) => ({ t: c.title, m: c.match, tag: "cevher" })),
    ],
  });
}
