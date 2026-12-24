/**
 * Radar fiyat alarmı (cron, 3 saatte bir): tüm oyuncuların Radar'ındaki oyunların fiyatı izlenir;
 * büyük indirimde ya da şimdiye kadarki en düşük fiyatta o oyun Radar'ında olan herkese zil bildirimi gider.
 *
 * - Mağazalar: Steam Türkiye (doğrudan) + Epic, GOG, Microsoft Store, Ubisoft, EA, Battle.net (IsThereAnyDeal, TR).
 *   PlayStation Store ve Nintendo eShop'un fiyat servisi yok: izlenmez.
 * - Steam eşleşmesi: listedeki Steam kimliği; yoksa IGDB kimliğinden Steam'e (external_games), 30 gün önbellek.
 * - Fiyat geçmişi: price_watch/{appId} (Steam) ve price_watch/{oyun}__{mağaza} (diğerleri; yalnızca sunucu).
 *   Karar: app/utils/radar/priceAlert.ts. ITAD mağazanın tarihi en düşüğünü verirse ilk günden "en düşük" denir.
 * - Bildirim: oyun başına turda en fazla bir tane (en iyi teklif); aynı fiyat için tek kayıt.
 */
import { apiFetch } from "../../integrations/api/apiClient";
import { docBatchGet, docCommit, type WriteOp } from "../../infra/docStore";
import { cacheGet, cacheSet } from "../../infra/cache";
import { fetchSteamStorePrices, steamHeaderUrl } from "../../integrations/steam/steamApi";
import { igdbQueued, normName } from "../library/timeToBeat";
import { itadPrices } from "../../integrations/itad/itadPrices";
import { observePrice, readWatch, type PriceObs, type PriceWatch } from "~/utils/radar/priceAlert";

const WATCH_COLL = "price_watch";
const MAX_APPS = 2_000;
/** ITAD'a sorulan en fazla oyun (önbellekte 6 saat; çoğu turda istek gitmez) */
const MAX_ITAD = 1_500;
const BUDGET_MS = 70_000;
const MAP_TTL = 30 * 86_400;
const MAP_MISS_TTL = 7 * 86_400;

type RadarRow = { uid: string; id: string; name: string; steamAppId: number | null; igdbId: number | null };
export type PriceWatchResult = { ok: boolean; users: number; games: number; apps: number; priced: number; shops: number; alerts: number; notified: number; ms: number; errors: string[] };

/** IGDB oyun kimliği → Steam uygulama kimliği (0: Steam'de yok) */
export async function igdbToSteam(ids: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const missing: number[] = [];
  const hits = await Promise.all(ids.map((id) => cacheGet<number>(`price:igdb2steam:v1:${id}`).catch(() => null)));
  ids.forEach((id, i) => (hits[i] != null ? hits[i]! > 0 && out.set(id, hits[i]!) : missing.push(id)));
  for (let i = 0; i < missing.length; i += 100) {
    const part = missing.slice(i, i + 100);
    let rows: { game?: number; uid?: string }[] = [];
    try {
      rows = await igdbQueued("external_games", `fields game,uid; where external_game_source = 1 & game = (${part.join(",")}); limit 500;`);
    } catch {
      continue; // IGDB yoksa sonra tekrar denenir
    }
    const found = new Map<number, number>();
    for (const r of rows) {
      const app = Number(r.uid);
      if (r.game && app > 0 && !found.has(r.game)) found.set(r.game, app);
    }
    for (const id of part) {
      const app = found.get(id) || 0;
      if (app) out.set(id, app);
      void cacheSet(`price:igdb2steam:v1:${id}`, app, app ? MAP_TTL : MAP_MISS_TTL);
    }
  }
  return out;
}

type Game = { key: string; name: string; app: number; uids: Set<string> };
type Offer = { shop: string; watchId: string; obs: PriceObs; url: string | null };
type Alert = NonNullable<ReturnType<typeof observePrice>["alert"]> & { shop: string; url: string | null };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);
const cents = (n: unknown) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n) * 100) : null);

export async function runPriceWatch(now = Date.now()): Promise<PriceWatchResult> {
  const started = Date.now();
  const errors: string[] = [];
  const rows = await apiFetch<RadarRow[]>("/internal/lists/all/upcoming_games", { timeout: 20_000 });

  // Oyun başına grup: Steam numarası > IGDB > ad
  const igdbMap = await igdbToSteam([...new Set(rows.filter((r) => !r.steamAppId && r.igdbId).map((r) => r.igdbId!))]);
  const games = new Map<string, Game>();
  for (const r of rows) {
    const app = r.steamAppId || (r.igdbId ? igdbMap.get(r.igdbId) : 0) || 0;
    const name = String(r.name || "").trim();
    const key = app ? `s${app}` : r.igdbId ? `i${r.igdbId}` : name ? `n${slug(normName(name))}` : "";
    if (!key) continue;
    const g = games.get(key) || { key, name, app, uids: new Set<string>() };
    g.uids.add(r.uid);
    games.set(key, g);
  }
  const list = [...games.values()];
  const apps = [...new Set(list.map((g) => g.app).filter((a) => a > 0))].slice(0, MAX_APPS);

  const [steam, itad] = await Promise.all([
    fetchSteamStorePrices(apps, { cc: "TR" }).catch((e) => {
      errors.push(`steam:${String(e?.message || e).slice(0, 80)}`);
      return [];
    }),
    itadPrices([...new Set(list.map((g) => g.name).filter(Boolean))].slice(0, MAX_ITAD), "TR", { batch: 100 }).catch((e) => {
      errors.push(`itad:${String(e?.message || e).slice(0, 80)}`);
      return null;
    }),
  ]);
  const steamOf = new Map(steam.map((p) => [p.appId, p]));
  const shopsOf = itad?.items || new Map();

  // Oyun başına teklifler (mağaza başına ayrı fiyat geçmişi: para birimleri ve indirimler ayrı)
  const offers = new Map<string, Offer[]>();
  for (const g of list) {
    const out: Offer[] = [];
    const p = g.app ? steamOf.get(g.app) : undefined;
    if (p) {
      out.push({
        shop: "Steam",
        watchId: String(g.app),
        url: `https://store.steampowered.com/app/${g.app}/`,
        obs: { final: p.final, initial: p.initial, cut: p.discountPct, currency: p.currency, isFree: p.isFree },
      });
    }
    for (const d of shopsOf.get(g.name) || []) {
      out.push({
        shop: d.shop,
        watchId: `${g.key}__${slug(d.shop)}`,
        url: d.url,
        obs: {
          final: cents(d.amount),
          initial: cents(d.regular),
          cut: Math.round(Number(d.cut) || 0),
          currency: String(d.currency || "TRY").toUpperCase(),
          isFree: false,
          knownLow: cents(d.storeLow),
        },
      });
    }
    if (out.length) offers.set(g.key, out);
  }
  const paths = [...offers.values()].flat().map((o) => `${WATCH_COLL}/${o.watchId}`);
  const prev = new Map<string, unknown>();
  for (let i = 0; i < paths.length; i += 500) {
    const part = await docBatchGet(paths.slice(i, i + 500)).catch(() => new Map<string, unknown>());
    for (const [k, v] of part) prev.set(k, v);
  }

  const watchOps: WriteOp[] = [];
  const notifyOps: WriteOp[] = [];
  let alerts = 0;
  for (const g of list) {
    const os = offers.get(g.key);
    if (!os) continue;
    let best: Alert | null = null;
    for (const o of os) {
      const path = `${WATCH_COLL}/${o.watchId}`;
      const { watch, alert } = observePrice(readWatch(prev.get(path), g.app), g.app, o.obs, now);
      watchOps.push({ type: "set", path, data: watch as unknown as Record<string, unknown> });
      if (!alert) continue;
      // En iyi teklif: "en düşük" önce, sonra büyük indirim
      if (!best || (alert.kind === "low" && best.kind !== "low") || (alert.kind === best.kind && alert.cut > best.cut)) {
        best = { ...alert, shop: o.shop, url: o.url };
      }
    }
    if (best) {
      alerts += 1;
      const sp = g.app ? steamOf.get(g.app) : undefined;
      for (const uid of g.uids) {
        notifyOps.push({
          type: "set",
          path: `registered_users/${uid}/notifications/price_${g.key}_${slug(best.shop)}_${best.price}`,
          data: {
            type: "price_drop",
            appId: g.app || null,
            gameName: sp?.name || g.name,
            gameImage: sp?.headerUrl || (g.app ? steamHeaderUrl(g.app) : null),
            shop: best.shop,
            url: best.url,
            price: best.price,
            regular: best.regular,
            cut: best.cut,
            currency: best.currency,
            low: best.kind === "low",
            read: false,
            createdAtMs: now,
          },
        });
      }
    }
    if (Date.now() - started > BUDGET_MS) {
      errors.push("budget");
      break;
    }
  }

  for (let i = 0; i < watchOps.length; i += 200) {
    await docCommit(watchOps.slice(i, i + 200)).catch((e) => errors.push(`watch:${String(e?.message || e).slice(0, 80)}`));
  }
  let notified = 0;
  for (let i = 0; i < notifyOps.length; i += 200) {
    const part = notifyOps.slice(i, i + 200);
    await docCommit(part)
      .then(() => (notified += part.length))
      .catch((e) => errors.push(`notify:${String(e?.message || e).slice(0, 80)}`));
  }
  return {
    ok: true,
    users: new Set(rows.map((r) => r.uid)).size,
    games: list.length,
    apps: apps.length,
    priced: steamOf.size,
    shops: [...shopsOf.values()].reduce((a: number, l: unknown[]) => a + l.length, 0),
    alerts,
    notified,
    ms: Date.now() - started,
    errors,
  };
}

/** Sayfa: oyun başına izlenen fiyat (Radar kartında rozet) */
export async function priceWatchOf(appIds: number[]): Promise<Map<number, PriceWatch>> {
  const ids = [...new Set(appIds.filter((a) => a > 0))].slice(0, 200);
  const docs = await docBatchGet(ids.map((a) => `${WATCH_COLL}/${a}`)).catch(() => new Map());
  const out = new Map<number, PriceWatch>();
  for (const a of ids) {
    const w = readWatch(docs.get(`${WATCH_COLL}/${a}`), a);
    if (w) out.set(a, w);
  }
  return out;
}
