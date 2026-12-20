/**
 * Kabul edilmiş arkadaşların durumu ve oyun saatleri. Yalnızca oturum sahibinin arkadaşları okunur.
 * Gizlilik: "canlı" görünürlüğünü kapatanın durumu, platformlarını gizleyenin saatleri hiç dönmez.
 */
import { listItemKey } from "~/utils/games/autoListId";
import { readGameList } from "../library/gameLists";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import { SITE_ONLINE_MS, type FriendHoursRow, type FriendPlatform, type FriendStatus } from "~/utils/social/friendStatus";
import { parseLivePresence } from "~/utils/social/livePresence";
import { cached, cacheGet } from "../../infra/cache";
import { docBatchGet, docGet, docList } from "../../infra/docStore";
import { LIVE_ROSTER_KEY, type LiveRoster } from "./liveFriendNotify";
import { steamGet, steamHeaderUrl } from "../../integrations/steam/steamApi";
import { fitGames } from "../play-fit/playFitLibrary";
import { normName, steamToIgdb } from "../library/timeToBeat";

const MAX_FRIENDS = 100;
const STATUS_TTL = 45;
const GAMES_TTL = 30 * 60;
/** Bundan az oynanan oyun (dk) gösterilmez */
const MIN_MINUTES = 30;

async function friendProfiles(uid: string) {
  const rows = await docList(`registered_users/${uid}/social`, ["status"]);
  const ids = rows.filter((r) => r.data.status === "accepted" && r.id !== uid).map((r) => r.id).slice(0, MAX_FRIENDS);
  if (!ids.length) return [];
  const docs = await docBatchGet(ids.map((id) => `registered_users/${id}`));
  return ids.flatMap((id) => {
    const d = docs.get(`registered_users/${id}`);
    return d ? [{ uid: id, d }] : [];
  });
}

/** Görünen ad (e-posta hiçbir zaman dönmez) */
const label = (d: Record<string, any>) =>
  [d.firstName, d.lastName].filter(Boolean).join(" ").trim() || String(d.displayName || d.username || "").trim() || "Oyuncu";
const steamIdOf = (d: Record<string, any>) => (/^\d{17}$/.test(String(d.steamId || "").trim()) ? String(d.steamId).trim() : "");

type Summary = { steamid?: string; personastate?: number; gameid?: string; gameextrainfo?: string; lastlogoff?: number };

export async function friendStatuses(uid: string): Promise<Record<string, FriendStatus>> {
  const { data } = await cached(`friends:status:v1:${uid}`, STATUS_TTL, async () =>
    statusesOf((await friendProfiles(uid)).filter((f) => resolveDiscoverPrivacy(f.d).showLive))
  );
  return data;
}

/** Profildeki durum; "canlı" görünürlüğünü kapatan oyuncununki yalnızca kendisine döner */
export async function playerStatus(me: string, uid: string): Promise<FriendStatus | null> {
  const { data } = await cached(`player:status:v1:${uid}`, STATUS_TTL, async () => {
    const d = await docGet(`registered_users/${uid}`);
    if (!d) return { open: false, status: null };
    return { open: resolveDiscoverPrivacy(d).showLive, status: (await statusesOf([{ uid, d }]))[uid] || null };
  });
  return data.open || me === uid ? data.status : null;
}

async function statusesOf(friends: { uid: string; d: Record<string, any> }[]): Promise<Record<string, FriendStatus>> {
  const steamIds = friends.map((f) => steamIdOf(f.d)).filter(Boolean);
  const [summaries, roster] = await Promise.all([
    steamIds.length
      ? steamGet<{ response?: { players?: Summary[] } }>("/ISteamUser/GetPlayerSummaries/v0002/", { steamids: steamIds.join(",") }).catch(() => null)
      : null,
    cacheGet<LiveRoster>(LIVE_ROSTER_KEY).catch(() => null),
  ]);
  const steam = new Map((summaries?.response?.players || []).map((p) => [String(p.steamid), p]));
  const now = Date.now();
  const out: Record<string, FriendStatus> = {};
  for (const { uid: id, d } of friends) {
    const s = steam.get(steamIdOf(d));
    const site = Date.parse(String(d.lastSeenAt || "")) || null;
    const seenMs = Math.max(site || 0, Number(s?.lastlogoff || 0) * 1000) || null;
    const live = parseLivePresence(d.livePresence, now);
    const game = String(s?.gameextrainfo || "").trim() || (s?.gameid ? "Steam" : "");
    const appId = Number(s?.gameid || 0);
    const playing = game
      ? { game, platform: "steam" as const, image: appId > 0 ? steamHeaderUrl(appId) : null }
      : live
        ? { game: live.game, platform: live.platform, image: live.iconUrl }
        : null;
    if (playing) {
      const prev = roster?.live?.[id];
      out[id] = { state: "playing", ...playing, sinceMs: prev?.game === playing.game ? prev.sinceMs : null, seenMs: now };
    } else if (Number(s?.personastate || 0) > 0 || (site && now - site < SITE_ONLINE_MS)) {
      out[id] = { state: "online", seenMs: now };
    } else if (seenMs) {
      out[id] = { state: "away", seenMs };
    }
  }
  return out;
}

/* ------------------------------------------------------------------ oyun saatleri */

type Played = {
  steam: [number, number][];
  /** Takip ölçümünden gelenler (son dönem, Aile Paylaşımı dahil); az sayıda oldukları için IGDB ile de eşleştirilir */
  recent: number[];
  named: [FriendPlatform, string, number][];
};

/** Steam: kütüphane + takip cron'unun son ölçümü · PSN / Xbox: son ölçüm · Epic / Nintendo: Connector kayıtları */
async function playedGames(uid: string, steamId: string): Promise<Played> {
  const { data } = await cached(`friends:games:v2:${uid}`, GAMES_TTL, async () => {
    const links = ["epic", "nintendo"] as const;
    const [scan, conns, owned] = await Promise.all([
      docGet(`discover_scan_state/${uid}`),
      docBatchGet(links.map((p) => `platform_connections/${uid}_${p}`)),
      steamId
        ? steamGet<{ response?: { games?: { appid: number; playtime_forever?: number }[] } }>("/IPlayerService/GetOwnedGames/v0001/", { steamid: steamId, include_played_free_games: 1 }).catch(() => null)
        : null,
    ]);
    const steam = new Map((owned?.response?.games || []).map((g) => [g.appid, Math.round(g.playtime_forever || 0)]));
    const out: Played = { steam: [], recent: [], named: [] };
    for (const [k, raw] of Object.entries((scan?.track?.snap || {}) as Record<string, number>)) {
      const min = Math.round(Number(raw) || 0);
      if (min < MIN_MINUTES) continue;
      const at = k.indexOf(":");
      const platform = k.slice(0, at);
      const key = k.slice(at + 1);
      if (platform === "steam") {
        steam.set(Number(key), Math.max(min, steam.get(Number(key)) || 0));
        out.recent.push(Number(key));
      }
      else if (platform === "psn" || platform === "xbox") out.named.push([platform, normName(key.replace(/_/g, " ")), min]);
    }
    out.steam = [...steam].filter(([, min]) => min >= MIN_MINUTES);
    for (const p of links) {
      if (!conns.has(`platform_connections/${uid}_${p}`)) continue;
      for (const { data: d } of await docList(`user_platform_games/${uid}/${p}`, ["title", "playtimeSeconds"])) {
        const min = Math.round((Number(d.playtimeSeconds) || 0) / 60);
        if (min >= MIN_MINUTES) out.named.push([p, normName(String(d.title || "")), min]);
      }
    }
    return out;
  });
  return data;
}

export type HoursItem = { key: string; id: number; appId: number; name: string };

type Target = { key: string; id: number; appId: number; name: string };
type Best = { platform: FriendPlatform; minutes: number };

/** Bir oyuncunun bu oyunda en uzun oynadığı platform */
function bestOf(p: Played, t: Target, igdb: Map<number, number>): Best | null {
  const hits: Best[] = [];
  for (const [app, minutes] of p.steam) if (app === t.appId || (t.id && igdb.get(app) === t.id)) hits.push({ platform: "steam", minutes });
  if (t.name) for (const [platform, name, minutes] of p.named) if (name === t.name) hits.push({ platform, minutes });
  return hits.sort((a, b) => b.minutes - a.minutes)[0] || null;
}

/** Oyunların IGDB ve Steam numaraları ile karşılaştırma adları */
async function resolveItems(items: HoursItem[], played: Played[]) {
  const [igdb, games] = await Promise.all([
    steamToIgdb([...played.flatMap((p) => p.recent), ...items.map((i) => i.appId).filter(Boolean)]),
    // Listedeki oyunun Steam numarası (oyuncunun tüm kütüphanesini IGDB ile eşleştirmeye gerek kalmaz)
    fitGames(items.filter((i) => i.id && !i.appId).map((i) => i.id)).catch(() => new Map()),
  ]);
  const targets = items.map((it): Target => ({
    key: it.key,
    id: it.id || igdb.get(it.appId) || 0,
    appId: it.appId || games.get(it.id)?.steamAppId || 0,
    name: normName(it.name),
  }));
  return { igdb, targets };
}

/** Oyuncunun "oynama listesi"ndeki süreleri (dakika). Epic ve Nintendo yalnızca kendisine ve arkadaşlarına açıktır. */
export async function listHours(me: string, uid: string): Promise<Record<string, number>> {
  const [d, social, list] = await Promise.all([
    docGet(`registered_users/${uid}`),
    me === uid ? null : docGet(`registered_users/${me}/social/${uid}`),
    readGameList(uid, "current_games"),
  ]);
  if (!d || !list.length || (me !== uid && !resolveDiscoverPrivacy(d).showPlatforms)) return {};
  const all = await playedGames(uid, steamIdOf(d));
  const close = me === uid || social?.status === "accepted";
  const played: Played = close ? all : { ...all, named: all.named.filter(([p]) => p !== "epic" && p !== "nintendo") };
  const items = list.slice(0, 60).flatMap(({ data }): HoursItem[] => {
    const key = listItemKey(data);
    if (!key) return [];
    const app = Number(data.steamAppId) || Number(key.match(/^steam_(\d+)$/)?.[1]) || 0;
    return [{ key, id: Number(key) || 0, appId: app, name: String(data.name || "") }];
  });
  const { igdb, targets } = await resolveItems(items, [played]);
  return Object.fromEntries(
    targets.flatMap((t) => {
      const best = bestOf(played, t, igdb);
      return best ? [[t.key, best.minutes]] : [];
    })
  );
}

/** Her oyun için oynayan arkadaşlar, en çok oynayan önce. Birden çok platformda oynadıysa en uzunu sayılır. */
export async function friendHours(uid: string, items: HoursItem[]): Promise<Record<string, FriendHoursRow[]>> {
  const friends = (await friendProfiles(uid)).filter((f) => resolveDiscoverPrivacy(f.d).showPlatforms);
  const played = await Promise.all(friends.map((f) => playedGames(f.uid, steamIdOf(f.d)).catch((): Played => ({ steam: [], recent: [], named: [] }))));
  const { igdb, targets } = await resolveItems(items, played);
  const out: Record<string, FriendHoursRow[]> = {};
  for (const t of targets) {
    const rows = friends.flatMap((f, i): FriendHoursRow[] => {
      const best = bestOf(played[i]!, t, igdb);
      return best ? [{ uid: f.uid, name: label(f.d), photo: String(f.d.avatarUrl || f.d.photoURL || "") || null, ...best }] : [];
    });
    if (rows.length) out[t.key] = rows.sort((a, b) => b.minutes - a.minutes);
  }
  return out;
}
