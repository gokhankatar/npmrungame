/**
 * POST /api/watch-fit/scene { text, kind } — "Hayalindeki hikâyeyi anlat": hikâyesi yazılana gerçekten uyan yapımlar.
 * 1) Yerel model en yakın 40 adayı bulur (sceneSearch.ts). 2) Gemini adayları okuyup uyanları seçer ve nedenini yazar,
 * bildiği başka uygun yapımları da ekler (sceneAi.ts). Gemini'ye ulaşılamazsa yerel sıralama döner (ai: false).
 * Jeton harcamaz; yalnızca hız sınırı var.
 */
import { SCENE_MAX, SCENE_MIN, type WatchCard, type WatchKind } from "~/utils/watch/watchFit";
import { logAnalysis } from "../../utils/modules/analysis/analysisLog";
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { loadCatalog, overviews } from "../../utils/modules/watch/mediaCatalog";
import { aiScene, type SceneCand } from "../../utils/modules/watch/sceneAi";
import { embedStats, sceneSearch } from "../../utils/modules/watch/sceneSearch";
import { quality, readState, toCard } from "../../utils/modules/watch/watchFitEngine";

const POOL = 60;
const LIMIT = 12;
type Ov = Map<string, { tr: string; en: string }>;

export default defineEventHandler(async (event): Promise<{ items: WatchCard[]; ai: boolean }> => {
  const uid = await requireUser(event);
  rateLimit(`watchfit:scene:${uid}`, 12, 10 * 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event).catch(() => ({}))) || {};
  const text = String(body.text || "").replace(/\s+/g, " ").trim().slice(0, SCENE_MAX);
  if (text.length < SCENE_MIN) throw createError({ statusCode: 400, statusMessage: "too_short" });
  const kind: WatchKind | "any" = body.kind === "film" || body.kind === "series" ? body.kind : "any";

  const stats = await embedStats();
  if (stats.vectors < 200) throw createError({ statusCode: 503, statusMessage: "index_building" });
  const [hits, state, cat] = await Promise.all([sceneSearch(text, { kind, limit: POOL, quality }), readState(uid), loadCatalog()]);
  const ov: Ov = await overviews(hits.map((h) => h.key)).catch(() => new Map());
  const cands: SceneCand[] = hits.map((h) => ({ key: h.key, d: h.d, ov: ov.get(h.key)?.en || ov.get(h.key)?.tr || "" }));
  const picks = await aiScene(text, kind, cands, cat);

  let items: WatchCard[];
  if (picks) {
    // Gemini'nin seçtikleri: uyum = onun puanı, gerekçe = hikâyede neyin uyduğu
    const more: Ov = await overviews(picks.filter((p) => !ov.has(p.key)).map((p) => p.key)).catch(() => new Map());
    items = picks.slice(0, LIMIT).map((p) =>
      toCard(p.key, cat.get(p.key)!, ov.get(p.key) || more.get(p.key), state.marks[p.key] || null, {
        match: p.score,
        reasons: p.why ? [{ k: "scene", text: p.why }] : [],
      })
    );
  } else {
    // Yerel sıralama: en yakın ~%90; e5 benzerlikleri dar bir bantta (0,7–0,9) olduğundan bu banda göre ölçeklenir
    const top = hits[0]?.score ?? 1;
    const FLOOR = 0.72;
    const pct = (s: number) => Math.round(Math.max(40, Math.min(92, 90 * Math.pow(Math.max(0, s - FLOOR) / Math.max(1e-6, top - FLOOR), 1.3))));
    items = hits.slice(0, LIMIT).map((h) => toCard(h.key, h.d, ov.get(h.key), state.marks[h.key] || null, { match: pct(h.score), reasons: [] }));
  }

  void logAnalysis({
    uid,
    type: "scene",
    title: `“${text.slice(0, 110)}${text.length > 110 ? "…" : ""}”`,
    detail: [kind === "film" ? "Film" : kind === "series" ? "Dizi" : "Film / dizi", picks ? "Gemini seçti" : "Yerel sıralama"],
    results: items.map((c) => ({ t: c.title, m: c.match })),
  });
  return { items, ai: !!picks };
});
