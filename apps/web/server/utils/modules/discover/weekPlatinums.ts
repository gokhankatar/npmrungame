/**
 * Keşfet "Bu hafta platinleyenler": son 7 günde bir oyunun bütün kupalarını / başarımlarını alanlar.
 *
 * - PlayStation: platin kupa ya da %100; tarih kupa listesinin son güncellenme anı.
 * - Steam / Xbox: platform açılış anını vermiyor. %100 olduğu ilk görüldüğü an kaydedilir
 *   (platinum_seen/{uid}); oyuncunun ilk taramasında zaten %100 olanlar eski sayılır, gösterilmez.
 *   Son 7 günde oynanmamış oyun da sayılmaz (tarama geç yetişmiş olabilir).
 * - Epic / Nintendo arkadaşa özel: burada yok. Platformlarını gizleyen hiç girmez.
 * - 10'dan az kupalı oyunlar sayılmaz.
 * Herkes aynı sonucu görür: saatte bir hazırlanır, eskiyince eldeki gösterilir, yenisi arkada hazırlanır.
 */
import type { PlatinumCard } from "~/utils/social/weekPlatinum";
import type { PlayerPlatformGame } from "~/utils/platforms/playerPlatform";
import { cacheGet, cacheKeys, cacheSet, cached } from "../../infra/cache";
import { docCommit, docGet } from "../../infra/docStore";
import { gameBannerArt, summary, SUMMARY_KEY } from "../library/playerPlatform";
import { nameToIgdb, normName } from "../library/timeToBeat";
import { getUser } from "../users/privateFields";
import { buildDiscoverHome } from "./discoverHome";

const KEY = "discover:platinums:v1";
const FRESH_MS = 3600_000;
const KEEP_SEC = 3 * 24 * 3600;
const WEEK_MS = 7 * 86_400_000;
const MIN_TOTAL = 10;
const SHOWN = 6;
const MAX_PLAYERS = 60;
const AT_ONCE = 4;
const PLATFORMS = ["steam", "psn", "xbox"] as const;
type P = (typeof PLATFORMS)[number];

type Stored = { at: number; cards: PlatinumCard[] };
type Row = Omit<PlatinumCard, "gameId" | "art">;
type Player = { uid: string; displayName: string; photoURL: string | null };

const isPlat = (p: P, g: PlayerPlatformGame) => g.full && (g.total ? g.total >= MIN_TOTAL : p === "xbox");

async function platformList(uid: string, d: Record<string, any>, p: P): Promise<PlayerPlatformGame[]> {
  // Yerelde PlayStation / Xbox token'ları yenilenmesin: yalnızca önbellekteki özet
  if (import.meta.dev && p !== "steam") return (await cacheGet<any>(SUMMARY_KEY(uid, p)).catch(() => null))?.list || [];
  return (await summary(uid, d, p).catch(() => null))?.list || [];
}

async function rowsOf(pl: Player, now: number): Promise<Row[]> {
  const d = await getUser(pl.uid);
  if (!d) return [];
  const lists = await Promise.all(PLATFORMS.map(async (p) => ({ p, list: await platformList(pl.uid, d, p) })));
  const state = await docGet(`platinum_seen/${pl.uid}`).catch(() => null);
  const seen: Record<string, number> = { ...((state?.seen as Record<string, number>) || {}) };
  const first = !state;
  let changed = first;
  const out: Row[] = [];
  for (const { p, list } of lists) {
    for (const g of list) {
      if (!isPlat(p, g)) continue;
      const key = `${p}:${normName(g.name)}`;
      let at = p === "psn" ? Number(g.lastAchAt || 0) : 0;
      if (!at) {
        if (!(key in seen)) {
          // İlk taramada ya da yakın zamanda oynanmamışsa eski platin
          seen[key] = first || now - Number(g.lastPlayedAt || 0) > WEEK_MS ? 0 : now;
          changed = true;
        }
        at = seen[key]!;
      }
      if (at && now - at <= WEEK_MS) {
        out.push({ id: `${pl.uid}/${key}`, uid: pl.uid, player: pl.displayName, photo: pl.photoURL, game: g.name, platform: p, total: g.total ?? null, minutes: g.minutes, at });
      }
    }
  }
  if (changed) await docCommit([{ type: "set", path: `platinum_seen/${pl.uid}`, data: { seen, updatedAtMs: now } }]).catch(() => {});
  return out;
}

async function build(): Promise<Stored> {
  const now = Date.now();
  const { data: home } = await cached(cacheKeys.discoverHome(), 180, () => buildDiscoverHome());
  const next = home.players.filter((p) => p.privacy.showPlatforms).slice(0, MAX_PLAYERS).values();
  const rows: Row[] = [];
  const work = async () => {
    for (const p of next) rows.push(...(await rowsOf(p, now).catch(() => [])));
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  // En yeni önce; aynı oyuncunun aynı oyunu (PS4 / PS5) bir kez
  const uniq = new Map<string, Row>();
  for (const r of rows.sort((a, b) => b.at - a.at)) {
    const k = `${r.uid}:${normName(r.game)}`;
    if (!uniq.has(k)) uniq.set(k, r);
  }
  const top = [...uniq.values()].slice(0, SHOWN);
  const [ids, arts] = await Promise.all([
    nameToIgdb(top.map((r) => r.game)).catch(() => new Map<string, number>()),
    Promise.all(top.map((r) => gameBannerArt(r.game).catch(() => null))),
  ]);
  const cards = top.map((r, i): PlatinumCard => ({ ...r, gameId: ids.get(normName(r.game)) || null, art: arts[i] || null }));
  const out = { at: now, cards };
  await cacheSet(KEY, out, KEEP_SEC);
  return out;
}

let running: Promise<Stored> | null = null;
const refresh = () => (running ??= build().finally(() => (running = null)));

export async function weekPlatinums(): Promise<PlatinumCard[]> {
  const old = await cacheGet<Stored>(KEY).catch(() => null);
  const live = (s: Stored) => s.cards.filter((c) => Date.now() - c.at <= WEEK_MS);
  if (old && Date.now() - old.at < FRESH_MS) return live(old);
  const job = refresh();
  if (!old) return live(await job);
  job.catch((e) => console.error("[discover] platinums:", String(e?.message || e).slice(0, 120)));
  return live(old);
}
