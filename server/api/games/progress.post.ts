/**
 * POST /api/games/progress — oyuncunun listesindeki oyunlar için ortalama bitirme süreleri ve
 * platformlardan gelen oynama süresiyle eşleşme.
 *
 * body: {
 *   items: [{ key, id?: IGDB oyun kimliği, appId?: Steam kimliği, name }] (en fazla 60)
 *          IGDB kimliği yoksa (Steam'den eklenen oyun) Steam kimliğinden eşlenir; yanıt satırı "key" ile döner
 *   steam?: [{ appId, min, last? }]                                       (en fazla 400; Steam'de oynananlar)
 *   named?: [{ platform: "psn" | "xbox" | "epic" | "nintendo", name, min: number | null, got?, total?, last? }]  (en fazla 600)
 *   last: platformun bildirdiği son oynama zamanı (ms)
 * }
 * Değerlendirme (evaluateCompletion) istemcide yapılır: Steam başarımları orada eklenir.
 */
import { requireUser, rateLimit } from "../../utils/companionHttp";
import { gameFacts, normName, steamToIgdb, type GameFacts } from "../../utils/timeToBeat";

type Item = { key: string; id: number; appId: number; name: string };
type SteamRow = { appId: number; min: number; last: number | null };
type Named = "psn" | "xbox" | "epic" | "nintendo";
const NAMED: Named[] = ["psn", "xbox", "epic", "nintendo"];
type NamedRow = { platform: Named; name: string; min: number | null; got?: number; total?: number; last: number | null };

export type ProgressSource = {
  platform: "steam" | Named;
  minutes: number | null;
  appId?: number;
  ach?: { got: number; total: number } | null;
  /** Son oynama zamanı (ms), platform bildiriyorsa */
  last?: number | null;
};
export type ProgressRow = {
  key: string;
  id: number;
  facts: GameFacts | null;
  sources: ProgressSource[];
};

/** 2000 sonrası, gelecekte olmayan bir zaman damgası (ms) */
const stamp = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 946_684_800_000 && n < Date.now() + 86_400_000 ? Math.round(n) : null;
};
const int = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : null);

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`progress:${uid}`, 20, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event)) || {};

  const items: Item[] = (Array.isArray(body.items) ? body.items : [])
    .slice(0, 60)
    .map((x: any) => ({
      key: String(x?.key ?? x?.id ?? "").slice(0, 80),
      id: int(x?.id) || 0,
      appId: int(x?.appId) || 0,
      name: String(x?.name || "").slice(0, 200),
    }))
    .filter((x: Item) => x.key && (x.id > 0 || x.appId > 0));
  const steam: SteamRow[] = (Array.isArray(body.steam) ? body.steam : [])
    .slice(0, 400)
    .map((x: any) => ({ appId: int(x?.appId) || 0, min: int(x?.min) ?? 0, last: stamp(x?.last) }))
    .filter((x: SteamRow) => x.appId > 0);
  const named: NamedRow[] = (Array.isArray(body.named) ? body.named : [])
    .slice(0, 600)
    .filter((x: any) => NAMED.includes(x?.platform))
    .map((x: any) => ({
      platform: x.platform,
      name: String(x?.name || "").slice(0, 200),
      min: x?.min == null ? null : int(x.min),
      got: int(x?.got) ?? undefined,
      total: int(x?.total) ?? undefined,
      last: stamp(x?.last),
    }))
    .filter((x: NamedRow) => x.name);
  if (!items.length) return { rows: [] as ProgressRow[] };

  const steamMap = await steamToIgdb([...steam.map((s) => s.appId), ...items.map((i) => i.appId)]);
  for (const it of items) if (!it.id && it.appId) it.id = steamMap.get(it.appId) || 0;
  const facts = await gameFacts(items.map((i) => i.id).filter((id) => id > 0));

  const byName = new Map<string, NamedRow[]>();
  for (const n of named) {
    const k = normName(n.name);
    if (k) byName.set(k, [...(byName.get(k) || []), n]);
  }

  const rows: ProgressRow[] = items.map((it) => {
    const sources: ProgressSource[] = [];
    for (const s of steam) {
      if ((it.appId && s.appId === it.appId) || (it.id && steamMap.get(s.appId) === it.id)) sources.push({ platform: "steam", minutes: s.min, appId: s.appId, last: s.last });
    }
    // PlayStation / Xbox / Epic / Nintendo: oyunun IGDB adı ya da listedeki adıyla birebir aynı ad
    const f = (it.id && facts.get(it.id)) || null;
    const keys = new Set([normName(it.name), normName(f?.name || "")].filter(Boolean));
    for (const k of keys) {
      for (const n of byName.get(k) || []) {
        if (sources.some((x) => x.platform === n.platform)) continue; // aynı platform iki kez sayılmaz
        sources.push({
          platform: n.platform,
          minutes: n.min,
          ach: n.total ? { got: Math.min(n.got || 0, n.total), total: n.total } : null,
          last: n.last,
        });
      }
    }
    return { key: it.key, id: it.id, facts: f, sources };
  });
  return { rows };
});
