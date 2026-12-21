/**
 * Kendi bitirme sürelerimiz: üyelerin Bitirdiklerim listesi × platformlardan gelen gerçek oynama süresi.
 *
 * Örnek toplama (worker saatte bir: /api/cron/community-ttb; üye başına günde bir):
 *   ttb_samples/{uid} = { games: { [igdbId]: { m, fm?, at } }, updatedAtMs }
 *   - m: oyun listede ilk görüldüğündeki süre (dk) = bitirme anına en yakın ölçüm. Sonradan oynamak şişirmesin diye dondurulur;
 *     ilk görüldüğünde 0'sa (platformda henüz yoksa) sonra doldurulur.
 *   - fm: oyunun bütün başarımları ilk görüldüğündeki süre (%100). İlk görüldüğünde zaten %100'se m ana hikâyeye sayılmaz.
 * Gizlilik: platformlarını gizleyen hiç girmez; dışarıya yalnızca oyun başına ortanca ve kişi sayısı çıkar.
 *
 * Özet (her turun sonunda): ops/community_ttb = { at, games: { [igdbId]: { main?: {h, n}, full?: {h, n} } } }
 *   - Ortanca (medyan); 30 dakikadan kısa, IGDB süresinin dörtte birinden az ya da dört katından fazla olanlar atılır.
 *   - Sonu olmayan oyunlar (çok oyunculu) hiç hesaplanmaz.
 */
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import type { FriendPlatform } from "~/utils/social/friendStatus";
import type { PlayerPlatformGame } from "~/utils/platforms/playerPlatform";
import { cacheGet, cacheSet } from "../../infra/cache";
import { docCommit, docGet, docList } from "../../infra/docStore";
import { getUser, listUsers } from "../users/privateFields";
import { readGameList } from "./gameLists";
import { isEndless, loadEndless } from "./endlessConfig";
import { summary, SUMMARY_KEY } from "./playerPlatform";
import { gameFacts, nameToIgdb, normName } from "./timeToBeat";

const STATE = "ttb_samples";
const SUMMARY_DOC = "ops/community_ttb";
const REDIS_KEY = "ttb:community:v1";
const SCAN_EVERY_MS = 20 * 3600_000;
const BUDGET_MS = Number(process.env.COMMUNITY_TTB_BUDGET_MS || 45_000);
const PLATFORMS: FriendPlatform[] = ["steam", "psn", "xbox", "epic", "nintendo"];
/** Bu kadar kişiden azsa site IGDB süresini öne koyar */
export const COMMUNITY_MIN = 5;

type Sample = { m: number; fm?: number; full0?: boolean; at: number };
export type CommunityTime = { h: number; n: number };
export type CommunityTtb = { main: CommunityTime | null; full: CommunityTime | null };
type Summary = { at: number; games: Record<string, { main?: CommunityTime; full?: CommunityTime }> };

async function libraryOf(uid: string, d: Record<string, any>, p: FriendPlatform): Promise<PlayerPlatformGame[]> {
  // Yerelde PSN / Xbox oturumu yenilenmez (gerçek oturumlar canlıyla ortak)
  if (import.meta.dev && (p === "psn" || p === "xbox")) return (await cacheGet<any>(SUMMARY_KEY(uid, p)).catch(() => null))?.list || [];
  return (await summary(uid, d, p).catch(() => null))?.list || [];
}

/** Bir üyenin bitirdiği oyunların bugünkü süresi ve %100 durumu (oyun adına göre, platformlar arasında en yüksek) */
async function measure(uid: string, d: Record<string, any>) {
  const [done, ...libs] = await Promise.all([readGameList(uid, "completed_games"), ...PLATFORMS.map((p) => libraryOf(uid, d, p))]);
  const best = new Map<string, { m: number; full: boolean }>();
  for (const g of libs.flat()) {
    const k = normName(g.name);
    if (k.length < 2) continue;
    const cur = best.get(k);
    best.set(k, { m: Math.max(cur?.m || 0, g.minutes || 0), full: !!cur?.full || !!g.full });
  }
  const names = done.map((x) => String(x.data.name || "").trim()).filter((n) => n && !isEndless(n));
  const ids = await nameToIgdb(names).catch(() => new Map<string, number>());
  const out = new Map<number, { m: number; full: boolean }>();
  for (const n of names) {
    const id = ids.get(normName(n));
    if (!id) continue;
    out.set(id, best.get(normName(n)) || { m: 0, full: false });
  }
  return out;
}

function merge(old: Record<string, Sample>, now: Map<number, { m: number; full: boolean }>, at: number) {
  const next: Record<string, Sample> = {};
  for (const [id, cur] of now) {
    const prev = old[id];
    const s: Sample = prev ? { ...prev } : { m: cur.m, at, ...(cur.full ? { full0: true, fm: cur.m } : {}) };
    // İlk ölçümde süre yoksa (platform geç bağlandı) ilk dolu ölçüm alınır
    if (prev && !prev.m && cur.m) s.m = cur.m;
    if (cur.full && !s.fm && cur.m) s.fm = cur.m;
    next[id] = s;
  }
  // Listeden çıkarılan oyun örneklerden de düşer
  return next;
}

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y);
  const mid = a.length >> 1;
  return a.length % 2 ? a[mid]! : (a[mid - 1]! + a[mid]!) / 2;
};
const round = (h: number) => (h >= 10 ? Math.round(h) : Math.round(h * 2) / 2);

async function aggregate(): Promise<Summary> {
  const rows = await docList(STATE, ["games"]).catch(() => []);
  const mains = new Map<number, number[]>(), fulls = new Map<number, number[]>();
  for (const r of rows) {
    for (const [k, s] of Object.entries((r.data.games || {}) as Record<string, Sample>)) {
      const id = Number(k);
      if (!id) continue;
      if (s.m && !s.full0) (mains.get(id) || mains.set(id, []).get(id)!).push(s.m / 60);
      if (s.fm) (fulls.get(id) || fulls.set(id, []).get(id)!).push(s.fm / 60);
    }
  }
  const ids = [...new Set([...mains.keys(), ...fulls.keys()])];
  const facts = await gameFacts(ids).catch(() => new Map());
  const games: Summary["games"] = {};
  for (const id of ids) {
    const ref = facts.get(id)?.ttb;
    const lo = (ref?.main || 0) * 0.25;
    const hi = ref ? 4 * Math.max(ref.main || 0, ref.extra || 0, ref.full || 0) || 500 : 500;
    const ok = (h: number) => h >= 0.5 && h >= lo && h <= hi;
    const main = (mains.get(id) || []).filter(ok);
    const full = (fulls.get(id) || []).filter(ok);
    const g: Summary["games"][string] = {};
    if (main.length) g.main = { h: round(median(main)), n: main.length };
    if (full.length) g.full = { h: round(median(full)), n: full.length };
    if (g.main || g.full) games[id] = g;
  }
  const out = { at: Date.now(), games };
  await docCommit([{ type: "set", path: SUMMARY_DOC, data: out }]).catch(() => {});
  await cacheSet(REDIS_KEY, out, 8 * 86400).catch(() => {});
  return out;
}

export async function runCommunityTtbPass() {
  const started = Date.now();
  await loadEndless().catch(() => null);
  const [users, states] = await Promise.all([
    listUsers(["uid", "steamId", "psnTokenExpiresAt", "xboxTokenExpiresAt"]),
    docList(STATE, ["updatedAtMs"]).catch(() => []),
  ]);
  const seen = new Map(states.map((s) => [s.id, Number(s.data.updatedAtMs || 0)]));
  const due = users
    .map((u) => String(u.data.uid || u.id))
    .filter((uid) => started - (seen.get(uid) || 0) >= SCAN_EVERY_MS)
    .sort((a, b) => (seen.get(a) || 0) - (seen.get(b) || 0));
  const res = { ok: true as const, due: due.length, scanned: 0, skipped: 0, failed: 0, games: 0 };
  for (const uid of due) {
    if (Date.now() - started > BUDGET_MS) break;
    const now = Date.now();
    try {
      const d = await getUser(uid);
      // Platformlarını gizleyen: örnekleri silinir, bir daha bakılana kadar girmez
      if (!d || !resolveDiscoverPrivacy(d).showPlatforms) {
        await docCommit([{ type: "set", path: `${STATE}/${uid}`, data: { games: {}, updatedAtMs: now } }]);
        res.skipped++;
        continue;
      }
      const old = ((await docGet(`${STATE}/${uid}`).catch(() => null))?.games || {}) as Record<string, Sample>;
      const games = merge(old, await measure(uid, d), now);
      await docCommit([{ type: "set", path: `${STATE}/${uid}`, data: { games, updatedAtMs: now } }]);
      res.scanned++;
    } catch {
      res.failed++;
    }
  }
  res.games = Object.keys((await aggregate()).games).length;
  return res;
}

/** Oyun sayfası: kendi oyuncularımızın ortanca süresi (yoksa null) */
export async function communityTtb(igdbId: number): Promise<CommunityTtb | null> {
  if (!igdbId) return null;
  let s = await cacheGet<Summary>(REDIS_KEY).catch(() => null);
  if (!s) {
    s = ((await docGet(SUMMARY_DOC).catch(() => null)) as Summary | null) || { at: 0, games: {} };
    await cacheSet(REDIS_KEY, s, 8 * 86400).catch(() => {});
  }
  const g = s.games[String(igdbId)];
  return g ? { main: g.main || null, full: g.full || null } : null;
}

/** Katalog sayfası: bütün özet */
export async function communityTtbAll(): Promise<Summary> {
  return (await cacheGet<Summary>(REDIS_KEY).catch(() => null)) || ((await docGet(SUMMARY_DOC).catch(() => null)) as Summary | null) || { at: 0, games: {} };
}
