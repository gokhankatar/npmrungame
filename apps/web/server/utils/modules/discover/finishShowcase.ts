/**
 * Keşfet "Jeneriği görenler": üyelerin son bitirdiği oyunlar; başarım yüzdesi, geniş görsel ve oynanış videosuyla.
 * Herkes aynı sonucu görür: bir kez hazırlanır, saklanır; eskiyince eldeki gösterilir, yenisi arkada hazırlanır.
 * Gizlilik: listesini kapatan hiç girmez, platformlarını kapatan yüzdesiz görünür; Epic / Nintendo yüzdesi hiç yazmaz (arkadaşa özel).
 */
import { finishScore, type FinishCard, type FinishProgress } from "~/utils/social/finishProgress";
import { cacheGet, cacheKeys, cacheSet, cached } from "../../infra/cache";
import { igdbImageUrl } from "../../integrations/igdb/igdb";
import { readGameList } from "../library/gameLists";
import { gameAchievements, wideArtwork, type ArtGame } from "../library/playerPlatform";
import { igdbQueued, nameToIgdb, normName } from "../library/timeToBeat";
import { buildDiscoverHome } from "./discoverHome";

const KEY = "discover:finishes:v2";
const FRESH_MS = 3600_000;
const KEEP_SEC = 7 * 24 * 3600;
const SHOWN = 9;
/** Oyuncu başına bakılan son bitirme ve gösterilen en fazla kart */
const RECENT = 6;
const EACH = 2;
/** Platform verisi dışarıdan gelir: oyuncu sayısı büyüyünce de tur kısa kalsın */
const MAX_PLAYERS = 60;
const AT_ONCE = 4;

type Stored = { at: number; cards: FinishCard[] };
type Row = Pick<FinishCard, "id" | "uid" | "player" | "photo" | "game" | "progress"> & { cover: string | null };
type Game = ArtGame & {
  first_release_date?: number;
  genres?: { id: number; name: string }[];
  screenshots?: { image_id?: string }[];
  videos?: { name?: string; video_id?: string }[];
};

async function rowsOf(p: { uid: string; displayName: string; photoURL: string | null; privacy: { showPlatforms: boolean } }): Promise<Row[]> {
  const done = (await readGameList(p.uid, "completed_games")).slice(0, RECENT);
  if (!done.length) return [];
  // Bir platform yanıt vermezse kart yüzdesiz görünür
  const find: (name: string) => FinishProgress | null = p.privacy.showPlatforms ? await gameAchievements(p.uid).catch(() => () => null) : () => null;
  return done.flatMap(({ id, data }) => {
    const game = String(data.name || "").trim();
    const cover = /^https:\/\//.test(String(data.background_image || "")) ? String(data.background_image) : null;
    return game ? [{ id: `${p.uid}/${id}`, uid: p.uid, player: p.displayName, photo: p.photoURL, game, progress: find(game), cover }] : [];
  });
}

/** Yüzdesi en yüksekler; aynı oyuncu ve aynı oyun sayfayı doldurmasın, yer kalırsa dolsun */
function pick(all: Row[]): Row[] {
  const sorted = [...all].sort((a, b) => finishScore(b.progress) - finishScore(a.progress));
  const out: Row[] = [];
  const per = new Map<string, number>(), games = new Set<string>();
  for (const strict of [true, false]) {
    for (const r of sorted) {
      if (out.length >= SHOWN || out.includes(r)) continue;
      if (strict && ((per.get(r.uid) || 0) >= EACH || games.has(normName(r.game)))) continue;
      out.push(r);
      per.set(r.uid, (per.get(r.uid) || 0) + 1);
      games.add(normName(r.game));
    }
  }
  return out.sort((a, b) => finishScore(b.progress) - finishScore(a.progress));
}

function pickVideo(list: Game["videos"]) {
  const ok = (list || []).filter((v) => /^[\w-]{11}$/.test(v.video_id || ""));
  const by = (re: RegExp) => ok.find((v) => re.test(v.name || ""));
  return (by(/gameplay/i) || by(/launch|release/i) || by(/trailer/i) || ok[0])?.video_id || null;
}

async function details(rows: Row[]): Promise<Map<string, Game>> {
  const ids = await nameToIgdb(rows.map((r) => r.game));
  if (!ids.size) return new Map();
  const art = ["artworks", "parent_game.artworks", "version_parent.artworks"].flatMap((x) => ["image_id", "width", "height", "artwork_type", "alpha_channel"].map((f) => `${x}.${f}`));
  const found = await igdbQueued<Game[]>(
    "games",
    `fields first_release_date,genres.name,screenshots.image_id,videos.name,videos.video_id,${art.join(",")}; where id = (${[...new Set(ids.values())].join(",")}); limit 50;`
  );
  const byId = new Map(found.map((g) => [g.id, g]));
  return new Map([...ids].flatMap(([name, id]) => (byId.has(id) ? [[name, byId.get(id)!] as const] : [])));
}

async function build(): Promise<Stored> {
  const { data: home } = await cached(cacheKeys.discoverHome(), 180, () => buildDiscoverHome());
  const next = home.players.filter((p) => p.privacy.showLists).slice(0, MAX_PLAYERS).values();
  const rows: Row[] = [];
  const work = async () => {
    for (const p of next) rows.push(...(await rowsOf(p).catch(() => [])));
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  const top = pick(rows);
  const info = await details(top).catch(() => new Map<string, Game>());
  const cards = top.map(({ cover, ...r }): FinishCard => {
    const g = info.get(normName(r.game));
    const shots = (g?.screenshots || []).flatMap((s) => igdbImageUrl(s.image_id, "1080p") || []).slice(0, 5);
    return {
      ...r,
      gameId: g?.id ?? null,
      year: g?.first_release_date ? new Date(g.first_release_date * 1000).getUTCFullYear() : null,
      genres: (g?.genres || []).slice(0, 2),
      art: (g && igdbImageUrl(wideArtwork(g), "1080p")) || shots[0] || cover,
      shots,
      video: pickVideo(g?.videos),
    };
  });
  const out = { at: Date.now(), cards };
  // IGDB yanıt vermediyse görselsiz hâli bir saat kalmasın
  if (cards.length) await cacheSet(KEY, info.size ? out : { ...out, at: out.at - FRESH_MS + 120_000 }, KEEP_SEC);
  return out;
}

let running: Promise<Stored> | null = null;
const refresh = () => (running ??= build().finally(() => (running = null)));

export async function finishShowcase(): Promise<FinishCard[]> {
  const old = await cacheGet<Stored>(KEY).catch(() => null);
  if (old && Date.now() - old.at < FRESH_MS) return old.cards;
  const job = refresh();
  if (!old) return (await job).cards;
  job.catch((e) => console.error("[discover] finishes:", String(e?.message || e).slice(0, 120)));
  return old.cards;
}
