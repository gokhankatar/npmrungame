/**
 * "Bana oyun öner": aday havuzu + puanlama. Adaylar:
 *  1) en sevdiği oyunların IGDB benzerleri, 2) sevdiği türlerde çok oylanmış, iyi puanlı oyunlar.
 * Oynadıkları (şu an oynadıkları dahil), bitirdikleri, daha önce analiz ettikleri, çıkmamış oyunlar ve platformunda olmayanlar elenir.
 */
import { userGamesPath } from "~/utils/games/channelOwnerGames";
import { analyzeFit, FIT_KEYWORDS, likeScores, type FitGame, type FitPlay, type FitResult } from "~/utils/play-fit/playFit";
import { analyzeTaste, TASTE_STYLES, TASTE_WORLDS, tastePlatformIds, type Taste } from "~/utils/play-fit/playFitTaste";
import { cacheGet, cacheSet } from "../../infra/cache";
import { fsBatchGet, fsGet, fsList } from "../../infra/firestoreAdmin";
import { fsGetUser } from "../users/privateFields";
import { fitGames } from "./playFitLibrary";
import { igdbQueued, normName, steamToIgdb } from "../library/timeToBeat";

const MAX_CANDIDATES = 200;
/** Daha eskiler bugün çoğunlukla zor açılır ya da sunucusu kapalıdır */
const MIN_YEAR = 2012;
const SINCE = Date.UTC(MIN_YEAR, 0, 1) / 1000;
/** Yakın puanlarda yeni oyun öne geçsin: 5 yıldan eski her yıl sıralamada bu kadar düşer (gösterilen puan değişmez) */
const AGE_STEP = 0.06;
const POOL_TTL_SEC = 3 * 24 * 3600;
/** Ana oyun, bağımsız ek, remake, remaster; DLC ve sürüm paketleri değil */
const BASE = "game_type = (0,4,8,9) & version_parent = null";

/** IGDB platformları: PC 6 · PS4 48, PS5 167 · Xbox One 49, Series 169 · Switch 130, Switch 2 508 */
export async function ownPlatforms(uid: string, user?: Record<string, any> | null): Promise<Set<number>> {
  const companions = [`platform_connections/${uid}_epic`, `platform_connections/${uid}_nintendo`];
  const [u, c] = await Promise.all([user ?? fsGetUser(uid), fsBatchGet(companions).catch(() => new Map())]);
  const out = new Set<number>();
  const add = (on: unknown, ids: number[]) => on && ids.forEach((i) => out.add(i));
  add(u?.steamId || c.has(companions[0]!), [6]);
  add(u?.psnRefreshToken || u?.psnAccessToken, [48, 167]);
  add(u?.xboxRefreshToken || u?.xboxAccessToken, [49, 169, 6]);
  add(c.has(companions[1]!), [130, 508]);
  return out;
}

/** Oyuncunun ortalamanın üstünde sevdiği türler (en güçlü 4) */
export function lovedGenres(plays: FitPlay[]): number[] {
  const likes = likeScores(plays);
  const mu = likes.reduce((a, b) => a + b, 0) / Math.max(1, likes.length);
  const score = new Map<number, number>();
  plays.forEach((p, i) => p.game.genres.forEach((g) => score.set(g, (score.get(g) || 0) + likes[i]! - mu * 0.8)));
  // 31 Macera ve 32 Bağımsız yapım çok geniş: tek başına zevk anlatmaz
  return [...score]
    .filter(([g, s]) => s > 0 && g !== 31 && g !== 32)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([g]) => g);
}

async function idQuery(key: string, where: string, limit: number): Promise<number[]> {
  const hit = await cacheGet<number[]>(key).catch(() => null);
  if (hit) return hit;
  const rows = await igdbQueued<{ id: number }[]>("games", `fields id; where ${where}; sort total_rating_count desc; limit ${limit};`);
  const ids = (rows || []).map((r) => r.id);
  if (ids.length) await cacheSet(key, ids, POOL_TTL_SEC).catch(() => {});
  return ids;
}

async function candidateIds(plays: FitPlay[]): Promise<number[]> {
  const likes = likeScores(plays);
  const played = new Set(plays.map((p) => p.game.id));
  const votes = new Map<number, number>();
  plays
    .map((p, i) => ({ p, like: likes[i]! }))
    .sort((a, b) => b.like - a.like)
    .slice(0, 30)
    .forEach(({ p, like }) => p.game.similar.forEach((id) => !played.has(id) && votes.set(id, (votes.get(id) || 0) + like)));
  const similar = [...votes].sort((a, b) => b[1] - a[1]).slice(0, 200).map(([id]) => id);

  const now = Math.floor(Date.now() / 1000);
  const genres = lovedGenres(plays).sort((a, b) => a - b);
  const [near, popular] = await Promise.all([
    similar.length
      ? igdbQueued<{ id: number }[]>(
          "games",
          `fields id; where id = (${similar.join(",")}) & ${BASE} & first_release_date > ${SINCE} & first_release_date < ${now} & total_rating_count >= 20 & total_rating >= 70; limit 200;`
        )
      : [],
    genres.length
      ? idQuery(`playfit:pool:v2:${genres.join("-")}`, `genres = (${genres.join(",")}) & ${BASE} & first_release_date > ${SINCE} & first_release_date < ${now} & total_rating >= 80 & total_rating_count >= 100`, 150)
      : [],
  ]);
  const ok = new Set((near || []).map((r) => r.id));
  return [...new Set([...similar.filter((id) => ok.has(id)).slice(0, 110), ...popular.filter((id) => !played.has(id))])].slice(0, MAX_CANDIDATES);
}

/** Adayları eler ve puanlar (en iyisi başta) */
export function rankCandidates(
  games: FitGame[],
  plays: FitPlay[],
  skip: { ids: Set<number>; names: Set<string>; platforms: Set<number> },
  score: (g: FitGame) => FitResult = (g) => analyzeFit(g, plays)
): FitResult[] {
  const ids = new Set([...skip.ids, ...plays.map((p) => p.game.id)]);
  const names = new Set([...skip.names, ...plays.map((p) => normName(p.game.name))]);
  const thisYear = new Date().getUTCFullYear();
  const rank = (r: FitResult) => r.score - Math.max(0, thisYear - (r.game.year || MIN_YEAR) - 5) * AGE_STEP;
  return games
    .filter(
      (g) =>
        !g.upcoming &&
        g.rating != null &&
        !ids.has(g.id) &&
        !names.has(normName(g.name)) &&
        (!skip.platforms.size || g.platforms.some((p) => skip.platforms.has(p)))
    )
    .map(score)
    .sort((a, b) => rank(b) - rank(a) || (b.game.rating || 0) - (a.game.rating || 0));
}

/** Bundan az oynanan oyun (dk) "oynadı" sayılmaz */
const PLAYED_MIN = 20;
type Known = { ids: Set<number>; names: Set<string> };
const NONE: Known = { ids: new Set(), names: new Set() };

/** Önerilmeyecek oyunlar: şu an oynadıkları, bitirdikleri, "daha önce oynadım" dedikleri ve takip ölçümünde süresi olanlar. Listeler her seferinde taze okunur. */
export async function knownGames(uid: string): Promise<Known> {
  const [lists, scan, user] = await Promise.all([
    Promise.all((["current_games", "completed_games", "target_2026_games"] as const).map((k) => fsList(userGamesPath(uid, k).join("/"), ["id", "name", "steamAppId"]))),
    fsGet(`discover_scan_state/${uid}`).catch(() => null),
    fsGet(`registered_users/${uid}`),
  ]);
  const played = user?.suggestionDismissed?.played;
  const ids = new Set<number>((Array.isArray(played) ? played : []).map(Number).filter((n) => n > 0));
  const names = new Set<string>();
  const apps: number[] = [];
  for (const { data: d } of lists.flat()) {
    const id = String(d.id ?? "");
    if (/^\d+$/.test(id)) ids.add(Number(id));
    apps.push(Number(d.steamAppId) || Number(id.match(/^steam_(\d+)$/)?.[1] || 0));
    names.add(normName(String(d.name || "")));
  }
  for (const [k, min] of Object.entries((scan?.track?.snap || {}) as Record<string, number>)) {
    if (!(Number(min) >= PLAYED_MIN)) continue;
    const [platform, key = ""] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf(":") + 1)];
    if (platform === "steam") apps.push(Number(key) || 0);
    else names.add(normName(key.replace(/_/g, " ")));
  }
  names.delete("");
  for (const id of (await steamToIgdb(apps.filter((a) => a > 0))).values()) ids.add(id);
  return { ids, names };
}

/** Adaylar ve puan sırası (en iyisi başta) */
export async function rankFit(uid: string, plays: FitPlay[], analysed: number[]) {
  const [candidates, platforms, known] = await Promise.all([
    candidateIds(plays).then(async (ids) => [...(await fitGames(ids)).values()]),
    ownPlatforms(uid),
    knownGames(uid),
  ]);
  return { candidates, ranked: rankCandidates(candidates, plays, { ids: new Set([...analysed, ...known.ids]), names: known.names, platforms }) };
}

/** En uygun oyunu, kaç aday arasından seçildiğini ve sonraki yakın oyunları döner */
export async function suggestFit(uid: string, plays: FitPlay[], analysed: number[]) {
  const { candidates, ranked } = await rankFit(uid, plays, analysed);
  return best(candidates, ranked);
}

/** Anket cevaplarına göre adaylar: favorilerinin benzerleri + sevdiği tarzların iyi puanlı oyunları */
async function tasteCandidateIds(taste: Taste, favs: FitGame[]): Promise<number[]> {
  const now = Math.floor(Date.now() / 1000);
  const base = `${BASE} & first_release_date > ${SINCE} & first_release_date < ${now}`;
  const cards = [...TASTE_STYLES, ...TASTE_WORLDS].filter((c) => taste.love.includes(c.key) || taste.worlds.includes(c.key));
  const platforms = [...tastePlatformIds(taste)].sort((a, b) => a - b);
  const on = platforms.length ? ` & platforms = (${platforms.join(",")})` : "";
  // Her kart kendi havuzunu getirir: az oyunlu tarzlar kalabalık türlerin altında kaybolmaz
  const pools = await Promise.all(
    cards.map((c) => {
      const field = (p: string) => c.keys.filter((k) => k.startsWith(p)).map((k) => k.slice(2));
      const words = field("k:").flatMap((v) => Object.keys(FIT_KEYWORDS).filter((w) => FIT_KEYWORDS[w] === v));
      const any = [
        field("g:").length && `genres = (${field("g:").join(",")})`,
        field("t:").length && `themes = (${field("t:").join(",")})`,
        field("m:").length && `game_modes = (${field("m:").join(",")})`,
        // IGDB'de süreye göre arama yok: uzun oyunlar genelde açık dünya RPG'leri, süresi tutmayan puan alamaz
        c.key === "long" && "(genres = (12) & themes = (38))",
        words.length && `keywords.name = (${words.map((w) => `"${w}"`).join(",")})`,
      ].filter(Boolean);
      return idQuery(`playfit:taste:v1:${c.key}:${platforms.join("-")}`, `(${any.join(" | ")}) & ${base}${on} & total_rating >= 70 & total_rating_count >= 15`, 60).catch(() => [] as number[]);
    })
  );
  const similar = [...new Set(favs.flatMap((g) => g.similar))].slice(0, 60);
  const out = new Set<number>(similar);
  for (let i = 0; i < 60 && out.size < MAX_CANDIDATES; i++) for (const p of pools) if (p[i] && out.size < MAX_CANDIDATES) out.add(p[i]!);
  return [...out];
}

export async function rankTaste(taste: Taste, favs: FitGame[], analysed: number[], known: Known = NONE) {
  const candidates = [...(await fitGames(await tasteCandidateIds(taste, favs))).values()];
  const skip = { ids: new Set([...analysed, ...taste.favs, ...known.ids]), names: new Set([...favs.map((g) => normName(g.name)), ...known.names]), platforms: tastePlatformIds(taste) };
  return { candidates, ranked: rankCandidates(candidates, [], skip, (g) => analyzeTaste(g, taste, favs)) };
}

export async function suggestTaste(...args: Parameters<typeof rankTaste>) {
  const { candidates, ranked } = await rankTaste(...args);
  return best(candidates, ranked);
}

/** "Bunlardan bitirdiğin var mı?" listesi: en olası öneriler, hangisinin önde olduğu belli olmasın diye ada göre */
const CHECK = 15;
export const checkList = (ranked: FitResult[]) =>
  ranked.slice(0, CHECK).map(toItem).sort((a, b) => a.name.localeCompare(b.name, "tr"));
const toItem = (r: FitResult) => ({ id: r.game.id, name: r.game.name, cover: r.game.cover, year: r.game.year });

function best(candidates: FitGame[], ranked: FitResult[]) {
  const best = ranked[0];
  if (!best) return null;
  return {
    target: candidates.find((g) => g.id === best.game.id)!,
    pick: {
      from: ranked.length,
      also: ranked.slice(1, 5).map(toItem),
    },
  };
}
