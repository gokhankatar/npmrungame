/**
 * Anasayfa "Platinleyenler": tüm zamanlarda en çok platin alan oyuncular.
 *
 * - Platin: PlayStation platin / %100, Steam ve Xbox %100.
 * - En az 10 kupası / başarımı olan oyunlar sayılır (CS2 gibi tek başarımlı oyunlar sayılmaz).
 *   Xbox toplamı vermezse sayılır (Keşfet'teki haftalık listeyle aynı kural).
 * - Aynı oyun (PS4 / PS5, Steam + PS) bir kez sayılır.
 * - Epic yalnızca sayıya katılır (sıralama puanı da sayıyor); oyun listesi arkadaşa özel olduğundan
 *   "son platin" olarak Epic oyunu gösterilmez. Nintendo başarım vermez. Platformlarını gizleyen hiç girmez.
 * Herkes aynı sonucu görür: 6 saatte bir hazırlanır, eskiyince eldeki gösterilir, yenisi arkada hazırlanır.
 */
import type { PlayerPlatformGame } from "~/utils/platforms/playerPlatform";
import type { PlatinumBoardRow } from "~/utils/social/platinumBoard";
import { cacheGet, cacheKeys, cacheSet, cached } from "../../infra/cache";
import { gameBannerArt, summary, SUMMARY_KEY } from "../library/playerPlatform";
import { normName } from "../library/timeToBeat";
import { getUser } from "../users/privateFields";
import { buildDiscoverHome } from "./discoverHome";

const KEY = "discover:platinum-board:v2";
const FRESH_MS = 6 * 3600_000;
const KEEP_SEC = 7 * 24 * 3600;
const MIN_TOTAL = 10;
const SHOWN = 10;
const MAX_PLAYERS = 150;
const AT_ONCE = 4;
const PLATFORMS = ["psn", "steam", "xbox", "epic"] as const;
type P = (typeof PLATFORMS)[number];

type Stored = { at: number; rows: PlatinumBoardRow[] };
type Player = { uid: string; displayName: string; photoURL: string | null; badgeLevel: number | null };

const isPlat = (p: P, g: PlayerPlatformGame) => g.full && (g.total ? g.total >= MIN_TOTAL : p === "xbox");

async function platformList(uid: string, d: Record<string, any>, p: P): Promise<PlayerPlatformGame[]> {
  // Yerelde PlayStation / Xbox token'ları yenilenmesin: yalnızca önbellekteki özet
  if (import.meta.dev && (p === "psn" || p === "xbox")) return (await cacheGet<any>(SUMMARY_KEY(uid, p)).catch(() => null))?.list || [];
  return (await summary(uid, d, p).catch(() => null))?.list || [];
}

type Raw = Omit<PlatinumBoardRow, "last"> & { last: { game: string; platform: P; t: number } | null };

async function rowOf(pl: Player): Promise<Raw | null> {
  const d = await getUser(pl.uid);
  if (!d) return null;
  const lists = await Promise.all(PLATFORMS.map(async (p) => ({ p, list: await platformList(pl.uid, d, p) })));
  const seen = new Set<string>();
  const by: Record<P, number> = { psn: 0, steam: 0, xbox: 0, epic: 0 };
  let last: Raw["last"] = null;
  for (const { p, list } of lists) {
    for (const g of list) {
      if (!isPlat(p, g)) continue;
      const k = normName(g.name);
      if (!k || seen.has(k)) continue;
      seen.add(k);
      by[p] += 1;
      const t = Number(g.lastAchAt || g.lastPlayedAt || 0);
      if (p !== "epic" && (!last || t > last.t)) last = { game: g.name, platform: p, t };
    }
  }
  if (!seen.size) return null;
  return { uid: pl.uid, name: pl.displayName, photo: pl.photoURL, level: pl.badgeLevel, total: seen.size, by, last };
}

async function build(): Promise<Stored> {
  const { data: home } = await cached(cacheKeys.discoverHome(), 180, () => buildDiscoverHome());
  const next = home.players.filter((p) => p.privacy.showPlatforms).slice(0, MAX_PLAYERS).values();
  const raws: Raw[] = [];
  const work = async () => {
    for (const p of next) {
      const r = await rowOf(p).catch(() => null);
      if (r) raws.push(r);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const top = raws.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "tr")).slice(0, SHOWN);
  const arts = await Promise.all(top.map((r) => (r.last ? gameBannerArt(r.last.game).catch(() => null) : null)));
  const rows = top.map((r, i): PlatinumBoardRow => ({
    ...r,
    last: r.last ? { game: r.last.game, platform: r.last.platform, art: arts[i] || null } : null,
  }));
  const out = { at: Date.now(), rows };
  await cacheSet(KEY, out, KEEP_SEC);
  return out;
}

let running: Promise<Stored> | null = null;
const refresh = () => (running ??= build().finally(() => (running = null)));

export async function platinumBoard(): Promise<PlatinumBoardRow[]> {
  const old = await cacheGet<Stored>(KEY).catch(() => null);
  if (old && Date.now() - old.at < FRESH_MS) return old.rows;
  const job = refresh();
  if (!old) return (await job).rows;
  job.catch((e) => console.error("[discover] platinum-board:", String(e?.message || e).slice(0, 120)));
  return old.rows;
}
