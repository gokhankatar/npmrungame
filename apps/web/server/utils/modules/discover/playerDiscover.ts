/**
 * "Oyuncuları keşfet" ve profildeki "Ortak noktalarınız".
 * Oyunlar zaten düzenli çalışan taramalardan gelir (rank_scan_state, discover_scan_state) + Bitirdiklerim / Oynuyorum;
 * burada platformlara istek atılmaz. Farklı platformlardaki aynı oyun IGDB kimliğiyle eşleşir, eşleşmeyen sayılmaz.
 * Gizlilik her istekte uygulanır; oyun dizini (INDEX_KEY) dışarı hiç verilmez.
 */
import { listItemKey } from "~/utils/games/autoListId";
import { normName } from "~/utils/games/completion";
import { parseDiscoverModSettings } from "~/utils/admin/managerOps";
import { effectiveRankFromDoc } from "~/utils/ranking/rankScore";
import { resolveDiscoverPrivacy, type DiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import {
  commonOwned, FROM_LIST, FROM_PLATFORM, GUEST_TABS, matchWeight, mergeOwned, PLAYERS_PAGE, visibleOwned,
  type CommonGround, type OwnedRow, type PlayerCard, type PlayerFriend, type PlayerGame, type PlayerPlatform, type PlayersPage, type PlayerTab,
} from "~/utils/social/playerDiscover";
import { cached, cacheDel, cacheGet, cacheSet, cacheSetNx } from "../../infra/cache";
import { docGet, docList } from "../../infra/docStore";
import { steamHeadersFor } from "../../integrations/steam/steamApi";
import { readGameList } from "../library/gameLists";
import { nameToIgdb, steamToIgdb } from "../library/timeToBeat";
import { fitGames } from "../play-fit/playFitLibrary";
import { fillPlatformAvatars } from "./discoverHome";

const INDEX_KEY = "discover:owned:v1";
const INDEX_LOCK = "discover:owned:lock";
const INDEX_FRESH_MS = 30 * 60_000;
const INDEX_TTL = 24 * 3600;
const PEOPLE_KEY = "discover:people:v1";
const FIRST_WAIT_MS = 3_000;
/** Bundan az oynanan oyun ortak sayılmaz (dk) */
const MIN_MINUTES = 30;
/** Yeni konsol oyunlarının adı turda bu kadar arama ile eşlenir (nameToIgdb çağrı başına 10 arar); kalanı sonraki tura */
const NAME_ROUNDS = 4;

type Index = { at: number; games: Record<string, OwnedRow[]>; owners: Record<number, number>; /** IGDB → Steam numarası (kapak için) */ apps: Record<number, number> };

/* ------------------------------------------------------------------ oyun dizini */

async function buildIndex(): Promise<Index> {
  const [users, ranks, scans] = await Promise.all([docList("registered_users", ["uid"]), docList("rank_scan_state", ["steam"]), docList("discover_scan_state", ["track"])]);
  type Raw = { steam: Map<number, number>; named: [string, number][]; rows: OwnedRow[]; listed: number[] };
  const raw = new Map<string, Raw>(users.map((u) => [u.id, { steam: new Map(), named: [], rows: [], listed: [] }]));
  for (const { id, data } of ranks) {
    const r = raw.get(id);
    if (r) for (const [app, v] of Object.entries((data.steam || {}) as Record<string, number[]>)) if (Number(v?.[0]) >= MIN_MINUTES) r.steam.set(Number(app), Number(v[0]));
  }
  for (const { id, data } of scans) {
    const r = raw.get(id);
    if (!r) continue;
    for (const [k, v] of Object.entries((data.track?.snap || {}) as Record<string, number>)) {
      const min = Number(v) || 0;
      const at = k.indexOf(":");
      const platform = k.slice(0, at);
      const key = k.slice(at + 1);
      if (min < MIN_MINUTES) continue;
      if (platform === "steam") r.steam.set(Number(key), Math.max(min, r.steam.get(Number(key)) || 0));
      // Epic ve Nintendo oyunları yalnızca arkadaşlara açık: ortak sayıya girmez
      else if (platform === "psn" || platform === "xbox") r.named.push([normName(key.replace(/_/g, " ")), min]);
    }
  }
  const all = [...raw];
  for (let i = 0; i < all.length; i += 8) {
    await Promise.all(
      all.slice(i, i + 8).map(async ([uid, r]) => {
        for (const list of ["completed_games", "current_games"] as const) {
          for (const { id, data } of await readGameList(uid, list).catch(() => [])) {
            const key = listItemKey({ id, ...data });
            const app = Number(key.match(/^steam_(\d+)$/)?.[1]) || 0;
            if (app) r.listed.push(app);
            else if (key) r.rows.push([Number(key), 0, FROM_LIST]);
          }
        }
      })
    );
  }

  const bySteam = await steamToIgdb(all.flatMap(([, r]) => [...r.steam.keys(), ...r.listed]));
  const names = [...new Set(all.flatMap(([, r]) => r.named.map((n) => n[0])))];
  let byName = new Map<string, number>();
  for (let n = 0; n < NAME_ROUNDS; n++) {
    const next = await nameToIgdb(names);
    const grew = next.size > byName.size;
    byName = next;
    if (n && !grew) break;
  }

  const index: Index = { at: Date.now(), games: {}, owners: {}, apps: {} };
  for (const [app, id] of bySteam) index.apps[id] ??= app;
  for (const [uid, r] of all) {
    const rows = mergeOwned([
      ...r.rows,
      ...r.listed.map((app): OwnedRow => [bySteam.get(app) || 0, 0, FROM_LIST]),
      ...[...r.steam].map(([app, min]): OwnedRow => [bySteam.get(app) || 0, min, FROM_PLATFORM]),
      ...r.named.map(([name, min]): OwnedRow => [byName.get(name) || 0, min, FROM_PLATFORM]),
    ]);
    if (!rows.length) continue;
    index.games[uid] = rows;
    for (const [id] of rows) index.owners[id] = (index.owners[id] || 0) + 1;
  }
  return index;
}

async function rebuild(): Promise<Index> {
  const t0 = Date.now();
  const ix = await buildIndex();
  await cacheSet(INDEX_KEY, ix, INDEX_TTL);
  console.info(`[discover/players] index ${Object.keys(ix.games).length} oyuncu, ${Object.keys(ix.owners).length} oyun, ${Date.now() - t0} ms`);
  return ix;
}

const EMPTY: Index = { at: 0, games: {}, owners: {}, apps: {} };
/**
 * Hazırlamak uzun sürebilir (ilk seferde yeni oyunlar IGDB'de aranır): sayfa beklemez, eldeki döner ve
 * yenisi arkada hazırlanır (kopyalardan yalnızca biri). Hiç yoksa kısa süre beklenir, yetişmezse boş döner.
 */
async function ownedIndex(): Promise<Index> {
  const hit = await cacheGet<Index>(INDEX_KEY);
  if (hit && Date.now() - hit.at <= INDEX_FRESH_MS) return hit;
  let job: Promise<Index> | null = null;
  if (await cacheSetNx(INDEX_LOCK, 300)) {
    job = rebuild()
      .catch((e) => {
        console.warn("[discover/players] index:", String(e?.message || e).slice(0, 160));
        return EMPTY;
      })
      .finally(() => void cacheDel(INDEX_LOCK));
  }
  if (hit || !job) return hit || EMPTY;
  return Promise.race([job, new Promise<Index>((r) => setTimeout(() => r(EMPTY), FIRST_WAIT_MS))]);
}

/* ------------------------------------------------------------------ oyuncular */

type Person = Pick<PlayerCard, "uid" | "name" | "username" | "photo" | "platforms" | "score" | "platinum" | "level" | "joinedMs"> & { privacy: DiscoverPrivacy; rank: number; linked: boolean };

const FIELDS = [
  "uid", "username", "displayName", "photoURL", "avatarUrl", "psnAvatarUrl", "badgeLevel", "steamId", "psnOnlineId", "xboxXuid", "xboxGamertag", "youtubeChannelId", "createdAt",
  "discoverVisible", "discoverShowLive", "discoverShowLists", "discoverShowPlatforms", "playerCardScore", "playerCardGrade", "playerCardYear", "psnTrophyLevel", "psnEarnedTrophies",
  "playerRankPoints", "playerRankStats", "playerRankVersion",
];

async function people(): Promise<Person[]> {
  const { data } = await cached(PEOPLE_KEY, 60, async () => {
    const psn = new Map<string, string>();
    const rows = (await docList("registered_users", FIELDS)).map(({ id, data: d }) => {
      const steamId = /^\d{17}$/.test(String(d.steamId || "").trim()) ? String(d.steamId).trim() : null;
      const platforms: PlayerPlatform[] = [];
      if (steamId) platforms.push("steam");
      if (String(d.psnOnlineId || "").trim()) platforms.push("psn");
      if (String(d.xboxXuid || d.xboxGamertag || "").trim()) platforms.push("xbox");
      const avatar = String(d.psnAvatarUrl || "").trim().replace(/^http:\/\//i, "https://");
      if (avatar) psn.set(id, avatar);
      const rank = effectiveRankFromDoc(d);
      const score = Math.round(Number(d.playerCardScore));
      const username = String(d.username || d.displayName || "").trim() || "Oyuncu";
      const privacy = resolveDiscoverPrivacy(d);
      return {
        uid: id,
        name: String(d.displayName || username),
        username,
        photoURL: String(d.photoURL || d.avatarUrl || "") || null,
        steamId,
        platforms: privacy.showPlatforms ? platforms : [],
        score: score > 0 ? Math.min(100, score) : null,
        platinum: rank.platinum ?? null,
        level: Number(d.badgeLevel) > 0 ? Number(d.badgeLevel) : null,
        joinedMs: Date.parse(String(d.createdAt || "")) || null,
        privacy,
        rank: rank.points ?? -1,
        linked: platforms.length > 0 || String(d.youtubeChannelId || "").startsWith("UC"),
      };
    });
    await fillPlatformAvatars(rows, psn);
    return rows.map(({ steamId: _steamId, photoURL, ...p }): Person => ({ ...p, photo: photoURL }));
  });
  return data;
}

const friendOf = (d: Record<string, any>, me: string): PlayerFriend => (d.status === "accepted" ? "friends" : d.status === "pending" ? (d.initiatedBy === me ? "pending_out" : "pending_in") : "none");

/** Kapak ve adlar; IGDB cevap vermezse o oyun atlanır (uydurma ad yazılmaz) */
async function gameCards(ids: number[], index: Index): Promise<Map<number, PlayerGame & { genres: number[] }>> {
  if (!ids.length) return new Map();
  const games = await fitGames(ids).catch(() => new Map() as Awaited<ReturnType<typeof fitGames>>);
  const appOf = (id: number) => games.get(id)?.steamAppId || index.apps[id] || 0;
  const art = await steamHeadersFor([...games.keys()].map(appOf).filter(Boolean)).catch(() => new Map<number, string>());
  return new Map([...games].map(([id, g]) => [id, { id, name: g.name, image: art.get(appOf(id)) || g.cover, genres: g.genres }]));
}
const plain = (g: PlayerGame): PlayerGame => ({ id: g.id, name: g.name, image: g.image });

type Post = NonNullable<PlayerCard["post"]> & { at: number };
/** Süresi dolmamış oyun arkadaşı ilanları (yalnızca üyelere) */
async function activePosts(): Promise<Map<string, Post>> {
  const now = Date.now();
  const out = new Map<string, Post>();
  for (const { id, data: d } of await docList("lfg_posts")) {
    const game = String(d.game || "").trim().slice(0, 60);
    const at = Number(d.createdAtMs) || 0;
    if (!game || (Number(d.expiresAtMs) || at + 48 * 3600_000) <= now) continue;
    out.set(id, { game, platform: String(d.platform || "other"), mic: !!d.mic, note: String(d.note || "").trim().slice(0, 140), at });
  }
  return out;
}

export type PlayersQuery = { tab: PlayerTab; q: string; platform: PlayerPlatform | ""; page: number };

export async function discoverPlayers(me: string | null, { tab, q, platform, page }: PlayersQuery): Promise<PlayersPage> {
  if (!me && !GUEST_TABS.includes(tab)) throw createError({ statusCode: 401, statusMessage: "unauthorized" });
  const [all, mod, index, social, posts] = await Promise.all([
    people(),
    docGet("site_settings/discover").then((d) => parseDiscoverModSettings((d || {}) as Record<string, unknown>)),
    ownedIndex(),
    me ? docList(`registered_users/${me}/social`, ["status", "initiatedBy"]) : [],
    tab === "ortak-arayan" ? activePosts() : new Map<string, Post>(),
  ]);
  const hidden = new Set(mod.hiddenUids);
  const friends = new Map(social.map((s) => [s.id, friendOf(s.data, me!)]));
  const mine = (me && index.games[me]) || [];
  const term = q.toLocaleLowerCase("tr");

  let rows = all
    .filter((p) => p.uid !== me && p.privacy.visible && p.linked && !hidden.has(p.uid))
    .filter((p) => !term || p.name.toLocaleLowerCase("tr").includes(term) || p.username.toLocaleLowerCase("tr").includes(term))
    .filter((p) => !platform || p.platforms.includes(platform))
    .map((p) => {
      const owned = visibleOwned(index.games[p.uid] || [], p.privacy);
      const common = commonOwned(mine, owned);
      return { p, owned, common, weight: matchWeight(common, index.owners), post: posts.get(p.uid) || null };
    });
  type Row = (typeof rows)[number];
  // Son ölçüt hep uid: sayfalar arasında kimse atlanmaz, tekrar etmez
  const byRank = (a: Row, b: Row) => b.p.rank - a.p.rank || a.p.uid.localeCompare(b.p.uid);
  if (tab === "sana-ozel") rows = rows.filter((r) => friends.get(r.p.uid) !== "friends").sort((a, b) => b.weight - a.weight || byRank(a, b));
  else if (tab === "ortak") rows = rows.filter((r) => r.common.length).sort((a, b) => b.common.length - a.common.length || b.weight - a.weight || byRank(a, b));
  else if (tab === "en-iyiler") rows.sort((a, b) => (b.p.score ?? -1) - (a.p.score ?? -1) || byRank(a, b));
  else if (tab === "yeni") rows.sort((a, b) => (b.p.joinedMs || 0) - (a.p.joinedMs || 0) || byRank(a, b));
  else rows = rows.filter((r) => r.post).sort((a, b) => b.post!.at - a.post!.at || byRank(a, b));

  const from = page * PLAYERS_PAGE;
  const shown = rows.slice(from, from + PLAYERS_PAGE).map((r) => ({ ...r, pick: (r.common.length ? r.common.map((g) => g.id) : r.owned.map((g) => g[0])).slice(0, 5), top: r.owned.slice(0, 3).map((g) => g[0]) }));
  const cards = await gameCards([...new Set(shown.flatMap((r) => [...r.pick, ...r.top]))], index);
  return {
    tab,
    total: rows.length,
    page,
    more: from + PLAYERS_PAGE < rows.length,
    comparable: mine.length > 0,
    ready: index.at > 0,
    players: shown.map(({ p: { privacy: _privacy, rank: _rank, linked: _linked, ...p }, common, pick, top, post }) => ({
      ...p,
      friend: friends.get(p.uid) || "none",
      banner: top.flatMap((id) => cards.get(id)?.image || []),
      common: common.length,
      games: pick.flatMap((id) => (cards.has(id) ? [plain(cards.get(id)!)] : [])).slice(0, 3),
      post: post && { game: post.game, platform: post.platform, mic: post.mic, note: post.note },
    })),
  };
}

/* ------------------------------------------------------------------ profil */

const GROUND_GAMES = 12;
const accepted = async (uid: string) => new Set((await docList(`registered_users/${uid}/social`, ["status"])).filter((r) => r.data.status === "accepted").map((r) => r.id));

export async function commonGround(me: string, uid: string): Promise<CommonGround> {
  const none: CommonGround = { count: 0, games: [], genre: null, friends: 0 };
  if (me === uid) return none;
  const [profile, index, mineFriends, theirFriends] = await Promise.all([docGet(`registered_users/${uid}`), ownedIndex(), accepted(me), accepted(uid)]);
  if (!profile) return none;
  const common = commonOwned(index.games[me] || [], visibleOwned(index.games[uid] || [], resolveDiscoverPrivacy(profile)));
  const cards = await gameCards(common.slice(0, 60).map((g) => g.id), index);
  // En çok ortak oyunda geçen tür; tek oyundan tür çıkarılmaz
  const genres = new Map<number, number>();
  for (const c of cards.values()) for (const g of c.genres) genres.set(g, (genres.get(g) || 0) + 1);
  const [genre, hits] = [...genres].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] || [null, 0];
  return {
    count: common.length,
    games: common.flatMap((g) => (cards.has(g.id) ? [plain(cards.get(g.id)!)] : [])).slice(0, GROUND_GAMES),
    genre: hits > 1 ? genre : null,
    friends: [...mineFriends].filter((id) => theirFriends.has(id)).length,
  };
}
