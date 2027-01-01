/**
 * POST /api/games/progress — oyuncunun listesindeki oyunlar için ortalama bitirme süreleri ve
 * platformlardan gelen oynama süresiyle eşleşme.
 *
 * body: {
 *   items: [{ key, id?: IGDB oyun kimliği, appId?: Steam kimliği, name, bare? }] (en fazla 60)
 *          bare: kayıtta dikey kapak, yıl ya da tür yok → yanıtta IGDB'den "card" gelir
 *          IGDB kimliği yoksa (Steam'den eklenen oyun) Steam kimliğinden eşlenir; yanıt satırı "key" ile döner
 *   steam?: [{ appId, min, last? }]                                       (en fazla 400; Steam'de oynananlar)
 *   named?: [{ platform: "psn" | "xbox" | "epic" | "nintendo" | "ubisoft", name, min: number | null, got?, total?, last? }]  (en fazla 600)
 *   last: platformun bildirdiği son oynama zamanı (ms)
 *   steamLinked?: boolean  (kendi Steam hesabı bağlı; canlı listede olmayan oyunlar son ölçümden eklenir)
 * }
 *   player?: oyuncu uid'i. Yalnızca kanal sahibi kullanabilir (yönetim > oyuncu detayı); PSN/Xbox/Epic/Nintendo
 *          süreleri istemciden değil, o oyuncunun sunucudaki kayıtlarından gelir.
 * Değerlendirme (evaluateCompletion) istemcide yapılır: Steam başarımları orada eklenir.
 */
import { requireUser } from "../../utils/modules/auth/session";
import { rateLimit } from "../../utils/modules/connector/companionHttp";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { docGet, docList } from "../../utils/infra/docStore";
import { gameFacts, igdbCardGames, normName, steamToIgdb, type GameFacts } from "../../utils/modules/library/timeToBeat";

type Item = { key: string; id: number; appId: number; name: string; bare: boolean };
type SteamRow = { appId: number; min: number; last: number | null };
type Named = "psn" | "xbox" | "epic" | "nintendo" | "ubisoft";
const NAMED: Named[] = ["psn", "xbox", "epic", "nintendo", "ubisoft"];
type NamedRow = { platform: Named; name: string; min: number | null; got?: number; total?: number; last: number | null };

export type ProgressSource = {
  platform: "steam" | Named;
  /** Platformdaki adı (Steam'de yok) */
  name?: string;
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
  /** Yalnızca "bare" oyunlarda: kartın eksik kapağı, çıkış tarihi ve türleri */
  card?: { cover: string | null; released: string | null; genres: { name: string; slug?: string }[] };
  sources: ProgressSource[];
};

/** 2000 sonrası, gelecekte olmayan bir zaman damgası (ms) */
const stamp = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 946_684_800_000 && n < Date.now() + 86_400_000 ? Math.round(n) : null;
};
const int = (v: unknown) => (Number.isFinite(Number(v)) ? Math.max(0, Math.round(Number(v))) : null);

/** Takip cron'unun son ölçümü (Steam / PSN / Xbox) → satırlar */
function snapRows(scan: Record<string, any> | null): { steam: SteamRow[]; consoles: NamedRow[] } {
  const steam: SteamRow[] = [];
  const consoles: NamedRow[] = [];
  for (const [k, raw] of Object.entries((scan?.track?.snap || {}) as Record<string, number>)) {
    const min = int(raw) ?? 0;
    const appId = Number(k.match(/^steam:(\d+)$/)?.[1] || 0);
    const m = k.match(/^(psn|xbox):(.+)$/);
    if (appId) steam.push({ appId, min, last: null });
    else if (m) consoles.push({ platform: m[1] as Named, name: m[2]!.replace(/_/g, " "), min, last: null });
  }
  return { steam, consoles };
}

/**
 * Oyuncunun kendi kartı: canlı platform yanıtındaki boşlukları son ölçümle doldurur.
 * Steam kütüphanesi Aile Paylaşımı oyunlarını içermez; Xbox bazı oyunlarda süreyi boş döndürür.
 */
export function fillFromSnap(steam: SteamRow[], named: NamedRow[], scan: Record<string, any> | null, steamLinked: boolean) {
  const snap = snapRows(scan);
  const known = new Set(steam.map((s) => s.appId));
  const minutes = new Map(snap.consoles.map((c) => [`${c.platform}:${normName(c.name)}`, c.min]));
  return {
    steam: steamLinked ? [...steam, ...snap.steam.filter((s) => s.min > 0 && !known.has(s.appId))] : steam,
    named: named.map((n) => (n.min == null ? { ...n, min: minutes.get(`${n.platform}:${normName(n.name)}`) || null } : n)),
  };
}

/**
 * Başka bir oyuncunun süreleri: takip cron'unun son ölçümü (Steam/PSN/Xbox) + Connector kayıtları.
 * Steam ölçümü gerekli: kütüphane listesi Aile Paylaşımı ile oynanan oyunları içermiyor.
 */
async function playerRows(player: string): Promise<{ steam: SteamRow[]; named: NamedRow[] }> {
  const imports = async (platform: "epic" | "nintendo" | "ubisoft"): Promise<NamedRow[]> =>
    (await docList(`user_platform_games/${player}/${platform}`, ["title", "playtimeSeconds", "lastPlayedDate", "achievements"])).map(
      ({ data: d }) => ({
        platform,
        name: String(d.title || ""),
        min: typeof d.playtimeSeconds === "number" ? Math.round(d.playtimeSeconds / 60) : null,
        got: int(d.achievements?.unlocked) ?? undefined,
        total: int(d.achievements?.total) ?? undefined,
        last: stamp(Date.parse(String(d.lastPlayedDate || ""))),
      })
    );
  // Bir kaynak okunamazsa diğerleri yine gösterilsin
  const [scan, epic, nintendo, ubisoft] = await Promise.all([
    docGet(`discover_scan_state/${player}`).catch(() => null),
    imports("epic").catch(() => []),
    imports("nintendo").catch(() => []),
    imports("ubisoft").catch(() => []),
  ]);
  const { steam, consoles } = snapRows(scan);
  return { steam, named: [...consoles, ...epic, ...nintendo, ...ubisoft].filter((x) => x.name) };
}

export default defineEventHandler(async (event) => {
  const uid = await requireUser(event);
  rateLimit(`progress:${uid}`, 20, 60_000);
  setHeader(event, "Cache-Control", "private, no-store");
  const body = (await readBody(event)) || {};

  const player = String(body.player || "").trim();
  if (player && (!isChannelOwner(uid) || !/^[\w-]{1,128}$/.test(player))) {
    throw createError({ statusCode: 403, statusMessage: "Yetkisiz" });
  }

  const items: Item[] = (Array.isArray(body.items) ? body.items : [])
    .slice(0, 60)
    .map((x: any) => ({
      key: String(x?.key ?? x?.id ?? "").slice(0, 80),
      id: int(x?.id) || 0,
      appId: int(x?.appId) || 0,
      name: String(x?.name || "").slice(0, 200),
      bare: x?.bare === true,
    }))
    .filter((x: Item) => x.key && (x.id > 0 || x.appId > 0));
  let steam: SteamRow[] = (Array.isArray(body.steam) ? body.steam : [])
    .slice(0, 400)
    .map((x: any) => ({ appId: int(x?.appId) || 0, min: int(x?.min) ?? 0, last: stamp(x?.last) }))
    .filter((x: SteamRow) => x.appId > 0);
  const own: NamedRow[] = (Array.isArray(body.named) ? body.named : [])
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
  let named = own;
  if (player) {
    const rows = await playerRows(player);
    named = rows.named;
    const known = new Set(steam.map((s) => s.appId));
    steam.push(...rows.steam.filter((s) => !known.has(s.appId)));
  } else {
    const scan = await docGet(`discover_scan_state/${uid}`).catch(() => null);
    const filled = fillFromSnap(steam, own, scan, body.steamLinked === true);
    steam = filled.steam;
    named = filled.named;
  }

  const steamMap = await steamToIgdb([...steam.map((s) => s.appId), ...items.map((i) => i.appId)]);
  for (const it of items) if (!it.id && it.appId) it.id = steamMap.get(it.appId) || 0;
  const [facts, cards] = await Promise.all([
    gameFacts(items.map((i) => i.id).filter((id) => id > 0)),
    igdbCardGames(items.filter((i) => i.bare && i.id > 0).map((i) => i.id).slice(0, 50)),
  ]);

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
          name: n.name,
          minutes: n.min,
          ach: n.total ? { got: Math.min(n.got || 0, n.total), total: n.total } : null,
          last: n.last,
        });
      }
    }
    const c = it.bare ? cards.get(it.id) : null;
    const card = c
      ? {
          cover: c.cover_image || null,
          released: c.released || null,
          genres: (c.genres || []).map((g: any) => ({ name: String(g.name || ""), slug: g.slug })),
        }
      : undefined;
    return { key: it.key, id: it.id, facts: f, sources, card };
  });
  return { rows };
});
