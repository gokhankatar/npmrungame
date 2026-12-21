/**
 * Bir oyuncunun platform özeti (profil sayfası). Ziyaretçi sayısından bağımsız: sonuç oyuncu başına saklanır.
 * Gizlilik: platformlarını gizleyen hiç dönmez; oyun oyun liste ile Epic / Nintendo yalnızca kendisine ve arkadaşlarına açıktır.
 */
import { readGameList } from "./gameLists";
import { resolveDiscoverPrivacy } from "~/utils/social/discoverPrivacy";
import type { FinishProgress } from "~/utils/social/finishProgress";
import type { FriendPlatform } from "~/utils/social/friendStatus";
import { PRIVATE_PLATFORMS, type PlayerPlatform, type PlayerPlatformGame, type PlayerShowcaseGame } from "~/utils/platforms/playerPlatform";
import { cached } from "../../infra/cache";
import { docBatchGet, docGet } from "../../infra/docStore";
import { getUser } from "../users/privateFields";
import { connectorRows, type LibraryRow, psnRows, steamRows, xboxRows } from "../play-fit/playFitLibrary";
import { igdbImageUrl } from "../../integrations/igdb/igdb";
import { steamGet, steamHeaderUrl } from "../../integrations/steam/steamApi";
import { gameFacts, igdbQueued, nameToIgdb, normName, steamToIgdb } from "./timeToBeat";

const TTL_SEC = 3 * 3600;
const TOP = 4;
const LIST_MAX = 600;

const fail = (statusCode: number, statusMessage: string) => createError({ statusCode, statusMessage });
const steamIdOf = (d: Record<string, any>) => (/^\d{17}$/.test(String(d.steamId || "").trim()) ? String(d.steamId).trim() : "");

/** detail: oyun oyun listeyi görebilir mi */
async function access(me: string, uid: string) {
  const [d, social] = await Promise.all([getUser(uid), me === uid ? null : docGet(`registered_users/${me}/social/${uid}`)]);
  if (!d) throw fail(404, "player_not_found");
  if (me !== uid && !resolveDiscoverPrivacy(d).showPlatforms) throw fail(403, "platforms_hidden");
  return { d, detail: me === uid || social?.status === "accepted" };
}

/** Bağlı Epic / Nintendo'nun yalnızca adı: misafire ve arkadaş olmayana da görünür, özeti kilitlidir. Platformlarını gizleyende boş */
export async function linkedPrivatePlatforms(me: string | null, uid: string): Promise<FriendPlatform[]> {
  const d = await docGet(`registered_users/${uid}`);
  return d && (me === uid || resolveDiscoverPrivacy(d).showPlatforms) ? linked(uid) : [];
}

/** Ziyaretçinin verisini de görebildiği Epic / Nintendo */
async function privatePlatforms(me: string, uid: string): Promise<FriendPlatform[]> {
  const { detail } = await access(me, uid);
  return detail ? linked(uid) : [];
}

async function linked(uid: string): Promise<FriendPlatform[]> {
  const conns = await docBatchGet(PRIVATE_PLATFORMS.map((p) => `platform_connections/${uid}_${p}`));
  return PRIVATE_PLATFORMS.filter((p) => conns.has(`platform_connections/${uid}_${p}`));
}

async function readRows(uid: string, d: Record<string, any>, platform: FriendPlatform): Promise<LibraryRow[]> {
  if (platform === "steam") return steamIdOf(d) ? steamRows(uid, steamIdOf(d)) : [];
  if (platform === "psn") return d.psnAccessToken || d.psnRefreshToken ? psnRows(uid, d) : [];
  if (platform === "xbox") return d.xboxAccessToken || d.xboxRefreshToken ? xboxRows(uid, d) : [];
  return connectorRows(uid, platform);
}

/** Aile Paylaşımı ile oynanan Steam oyunlarının adı kütüphane yanıtında yoktur */
async function nameShared(rows: LibraryRow[]) {
  const ids = rows.filter((r) => r.appId && r.name === `steam_${r.appId}`).map((r) => r.appId!);
  if (!ids.length) return rows;
  const map = await steamToIgdb(ids).catch(() => new Map<number, number>());
  const facts = await gameFacts([...map.values()].filter((x) => x > 0)).catch(() => new Map());
  return rows.flatMap((r) => {
    if (!r.appId || r.name !== `steam_${r.appId}`) return [r];
    const name = facts.get(map.get(r.appId) || 0)?.name;
    return name ? [{ ...r, name }] : [];
  });
}

const safeImage = (u: string | null | undefined) => (/^https?:\/\//.test(String(u || "")) ? String(u).replace(/^http:/, "https:") : null);

/** Başarımı olmayan oyunlarda ilerleme: oynanan süre ana hikâye süresine (IGDB) oranlanır */
async function addStoryProgress(list: PlayerPlatformGame[], appIds: Map<PlayerPlatformGame, number>) {
  const clean = (s: string) => s.replace(/[™®©]/g, "").replace(/\s*[–-]\s*Nintendo Switch.*$/i, "").trim();
  // Steam: uygulama numarasıyla (kesin); diğerleri adla. Az oynananlar için IGDB'ye sorulmaz
  const played = list.filter((g) => g.minutes >= 30);
  const [steamMap, nameMap] = await Promise.all([
    steamToIgdb(played.flatMap((g) => (appIds.get(g) ? [appIds.get(g)!] : []))).catch(() => new Map<number, number>()),
    nameToIgdb(played.filter((g) => !appIds.get(g)).map((g) => clean(g.name))).catch(() => new Map<string, number>()),
  ]);
  const idOf = (g: PlayerPlatformGame) => (appIds.get(g) ? steamMap.get(appIds.get(g)!) : nameMap.get(normName(clean(g.name)))) || 0;
  const ids = [...new Set(played.map(idOf).filter((x) => x > 0))];
  if (!ids.length) return;
  const facts = await gameFacts(ids);
  for (const g of played) {
    const main = facts.get(idOf(g))?.ttb?.main;
    if (idOf(g)) g.igdbId = idOf(g);
    if (!main || main <= 0 || !g.minutes) continue;
    g.story = { pct: Math.min(100, Math.round((g.minutes / 60 / main) * 100)), mainH: main };
  }
}

/** Steam oyununun toplam başarım sayısı (anahtarsız uç, 14 gün saklanır). Bulunamazsa null */
function steamAchTotal(appId: number) {
  return cached(`steam:achtotal:v1:${appId}`, 14 * 86400, async () => {
    const r = await steamGet<{ achievementpercentages?: { achievements?: unknown[] } }>(
      "/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/",
      { gameid: appId }
    ).catch(() => null);
    // Hata saklanmasın (bir dahaki sefere yeniden denensin)
    if (!r) throw new Error("steam_ach_total");
    return r.achievementpercentages?.achievements?.length || 0;
  }).then((x) => x.data || null);
}

/** Steam satırlarında yalnızca açılan sayı var: toplamı ekle ki ilerleme çubuğu çıksın */
async function addSteamTotals(list: PlayerPlatformGame[], appIds: Map<PlayerPlatformGame, number>) {
  const need = list.filter((g) => g.got > 0 && !g.total && appIds.get(g)).slice(0, 150);
  for (let i = 0; i < need.length; i += 8) {
    await Promise.all(
      need.slice(i, i + 8).map(async (g) => {
        const t = await steamAchTotal(appIds.get(g)!).catch(() => null);
        if (t && t >= g.got) g.total = t;
      })
    );
  }
}

async function build(uid: string, d: Record<string, any>, platform: FriendPlatform): Promise<PlayerPlatform> {
  const rows = await nameShared((await readRows(uid, d, platform)).filter((r) => r.name && (r.minutes > 0 || r.got > 0)));
  // Manuel ve senkron kaydı olan aynı oyun bir kez sayılır
  const best = new Map<string, PlayerPlatformGame>();
  const appIds = new Map<PlayerPlatformGame, number>();
  for (const r of rows) {
    const key = r.appId ? `a${r.appId}` : normName(r.name) || r.name;
    const g: PlayerPlatformGame = {
      name: r.name,
      image: r.appId ? steamHeaderUrl(r.appId) : safeImage(r.image),
      minutes: Math.round(r.minutes),
      got: r.got,
      total: r.total,
      ...(r.pct ? { pct: r.pct } : {}),
      full: !!r.allAch,
      ...(r.appId ? { appId: r.appId } : {}),
      ...(r.lastPlayedAt ? { lastPlayedAt: r.lastPlayedAt } : {}),
      ...(r.lastAchAt ? { lastAchAt: r.lastAchAt } : {}),
    };
    const cur = best.get(key);
    if (r.appId) appIds.set(g, r.appId);
    if (!cur || g.minutes > cur.minutes) best.set(key, g);
  }
  const list = [...best.values()].sort((a, b) => b.minutes - a.minutes || b.got - a.got);
  await Promise.all([
    addStoryProgress(list, appIds).catch(() => {}),
    platform === "steam" ? addSteamTotals(list, appIds).catch(() => {}) : null,
  ]);
  return {
    platform,
    games: list.length,
    minutes: list.reduce((s, g) => s + g.minutes, 0),
    got: platform === "nintendo" ? null : list.reduce((s, g) => s + g.got, 0),
    full: list.filter((g) => g.full).length,
    top: list.slice(0, TOP),
    list: list.slice(0, LIST_MAX),
  };
}

/** Aynı sayfanın istekleri aynı anda gelir: platform bir kez okunur */
const running = new Map<string, Promise<PlayerPlatform>>();
export const SUMMARY_KEY = (uid: string, platform: FriendPlatform) => `player:platform:v7:${uid}:${platform}`;
export function summary(uid: string, d: Record<string, any>, platform: FriendPlatform) {
  const key = SUMMARY_KEY(uid, platform);
  const job = running.get(key) || cached(key, TTL_SEC, () => build(uid, d, platform)).then((r) => r.data).finally(() => running.delete(key));
  running.set(key, job);
  return job;
}

const ROMAN: Record<string, string> = { ii: "2", iii: "3", iv: "4" };
/** Sürüm farkını yok sayan ad: "God of War (2018)" = "God of War", "Space Marine II" = "Space Marine 2" */
const looseName = (name: string) =>
  normName(name.replace(/\(\d{4}\)/g, " "))
    .replace(/ (nintendo switch|enhanced edition|special edition|definitive edition|complete edition|remastered|series)\b.*$/, "")
    .replace(/\b(ii|iii|iv)\b/g, (x) => ROMAN[x]!);

/** "Bitirdiklerim" kayıtlarının süresi (dk), oyun adıyla eşleşir. Epic / Nintendo yalnızca kendisine ve arkadaşlarına açıktır. */
export async function finishedHours(me: string, uid: string): Promise<Record<string, number>> {
  const { d, detail } = await access(me, uid);
  const { data } = await cached(`player:finished:v1:${uid}:${detail ? 1 : 0}`, 30 * 60, async () => {
    const platforms: FriendPlatform[] = ["steam", "psn", "xbox", ...(await privatePlatforms(me, uid))];
    const [docs, ...all] = await Promise.all([
      readGameList(uid, "completed_games"),
      ...platforms.map((p) => summary(uid, d, p).catch(() => null)),
    ]);
    const best = new Map<string, number>();
    for (const g of all.flatMap((p) => p?.list || [])) {
      for (const n of new Set([normName(g.name), `~${looseName(g.name)}`])) if (n.length > 2 && g.minutes > (best.get(n) || 0)) best.set(n, g.minutes);
    }
    const hours = docs.flatMap(({ id, data: g }) => {
      const name = String(g.name || "");
      const min = best.get(normName(name)) || best.get(`~${looseName(name)}`);
      return min ? [[id, min] as const] : [];
    });
    return Object.fromEntries(hours);
  });
  return data;
}

/** Oyun adına göre alınan / toplam başarım (Steam, PlayStation, Xbox). Birden çok platformda varsa en yüksek oran */
export async function gameAchievements(uid: string): Promise<(name: string) => FinishProgress | null> {
  const d = await getUser(uid);
  if (!d || !resolveDiscoverPrivacy(d).showPlatforms) return () => null;
  const all = await Promise.all((["steam", "psn", "xbox"] as const).map((p) => summary(uid, d, p).then((r) => ({ p, list: r.list || [] })).catch(() => null)));
  const best = new Map<string, FinishProgress>();
  for (const s of all) {
    for (const g of s?.list || []) {
      if (!g.total || g.got <= 0) continue;
      const row = { got: Math.min(g.got, g.total), total: g.total, platform: s!.p };
      for (const n of new Set([normName(g.name), `~${looseName(g.name)}`])) {
        const cur = best.get(n);
        if (n.length > 2 && (!cur || row.got / row.total > cur.got / cur.total)) best.set(n, row);
      }
    }
  }
  return (name) => best.get(normName(name)) || best.get(`~${looseName(name)}`) || null;
}

type Artwork = { image_id?: string; width?: number; height?: number; artwork_type?: number; alpha_channel?: boolean };
export type ArtGame = { id: number; cover?: { image_id?: string }; artworks?: Artwork[]; parent_game?: { artworks?: Artwork[] }; version_parent?: { artworks?: Artwork[] } };

/** Yazısız geniş arka plan; yoksa diğer geniş görseller */
export function wideArtwork(g: ArtGame): string | undefined {
  const wide = (list: Artwork[] | undefined) =>
    (list || [])
      // 1: konsept çizimi (çoğu düz beyaz zemin)
      .filter((r) => r.image_id && r.artwork_type !== 1 && !r.alpha_channel && (r.width || 0) >= 1000 && (r.width || 0) / (r.height || 1) >= 1.4)
      .sort((a, b) => Number(b.artwork_type === 2) - Number(a.artwork_type === 2) || (b.width || 0) - (a.width || 0))[0]?.image_id;
  return wide(g.artworks) || wide(g.parent_game?.artworks) || wide(g.version_parent?.artworks);
}
/** Panel görseli: geniş görsel yoksa kapak */
const pickArt = (g: ArtGame) => igdbImageUrl(wideArtwork(g) || g.cover?.image_id, "1080p");

/** Platform sayfası bannerı: oyun adından geniş, yazısız görsel (yoksa kapak). 7 gün önbellekte */
export async function gameBannerArt(name: string): Promise<string | null> {
  const clean = String(name || "").replace(/[™®©]/g, "").trim().slice(0, 200);
  const key = normName(clean);
  if (key.length < 2) return null;
  // Eşleşme yoksa önbelleğe yazılmaz (IGDB o an yanıt vermemiş olabilir)
  const r = await cached(`game:banner:v1:${key.replace(/ /g, "_")}`, 7 * 24 * 3600, async () => {
    const id = (await nameToIgdb([clean])).get(key);
    if (!id) throw new Error("no_match");
    const F = ["artworks", "parent_game.artworks", "version_parent.artworks"]
      .flatMap((x) => ["image_id", "width", "height", "artwork_type", "alpha_channel"].map((f) => `${x}.${f}`))
      .join(",");
    const [g] = await igdbQueued<ArtGame[]>("games", `fields cover.image_id,${F}; where id = ${id}; limit 1;`);
    return { url: g ? pickArt(g) : null };
  }).catch(() => null);
  return r?.data.url ?? null;
}

/** Oyun sayfası: ortalama bitirme süreleri (saat) ve oyuncunun o platformdaki oynama süresi (dk) */
export async function gameStory(uid: string, platform: FriendPlatform, name: string) {
  const clean = String(name || "").replace(/[™®©]/g, "").replace(/\s*[–-]\s*Nintendo Switch.*$/i, "").trim().slice(0, 200);
  const key = normName(clean);
  if (key.length < 2) return { ttb: null, minutes: null, igdbId: 0 };
  const [id, list] = await Promise.all([
    nameToIgdb([clean]).then((m) => m.get(key) || 0).catch(() => 0),
    getUser(uid)
      .then((d) => (d ? summary(uid, d, platform) : null))
      .then((s) => s?.list || [])
      .catch(() => [] as PlayerPlatformGame[]),
  ]);
  const loose = looseName(clean);
  const mine = list.find((g) => normName(g.name) === key) || list.find((g) => looseName(g.name) === loose);
  const t = id ? (await gameFacts([id]).catch(() => new Map())).get(id)?.ttb : null;
  return {
    ttb: t && (t.main || t.extra || t.full) ? { main: t.main, extra: t.extra, full: t.full } : null,
    minutes: mine?.minutes || null,
    igdbId: id,
  };
}

const SHOWCASE = 5;
/** Profil bannerı: her platformdan en çok oynadığı hikâyeli oyun, kalan yerlere süreye göre sıradakiler. Online / süresiz oyunlar (CS2, Dota 2, FIFA…) girmez. */
export async function showcase(me: string, uid: string): Promise<PlayerShowcaseGame[]> {
  const { d, detail } = await access(me, uid);
  const key = `player:showcase:v3:${uid}:${detail ? 1 : 0}`;
  const { data } = await cached(key, TTL_SEC, async () => {
    const platforms: FriendPlatform[] = ["steam", "psn", "xbox", ...(await privatePlatforms(me, uid))];
    const all = await Promise.all(platforms.map((p) => summary(uid, d, p).catch(() => null)));
    const best = new Map<string, { name: string; minutes: number; appId: number; platform: FriendPlatform }>();
    const per = all.filter((p) => p?.list?.length).length > 2 ? 10 : 20;
    for (const g of all.flatMap((p) => p?.list?.slice(0, per).map((x) => ({ ...x, platform: p.platform })) || [])) {
      const n = looseName(g.name);
      if (!n || g.minutes < 60 || g.minutes <= (best.get(n)?.minutes || 0)) continue;
      best.set(n, { name: g.name.replace(/[™®©]/g, "").trim(), minutes: g.minutes, appId: Number(g.image?.match(/\/apps\/(\d+)\//)?.[1]) || 0, platform: g.platform });
    }
    // Online olan ya da görseli bulunamayanın yerine sıradaki girer
    const top = [...best.values()].sort((a, b) => b.minutes - a.minutes);
    const names = top.filter((g) => !g.appId).map((g) => g.name);
    // nameToIgdb çağrı başına en fazla 10 yeni ad arar
    const [byApp, ...found] = await Promise.all([
      steamToIgdb(top.map((g) => g.appId).filter(Boolean)),
      ...[0, 10, 20, 30, 40].map((i) => nameToIgdb(names.slice(i, i + 10))),
    ]);
    const byName = new Map(found.flatMap((m) => [...m]));
    const idOf = (g: (typeof top)[number]) => (g.appId ? byApp.get(g.appId) : byName.get(normName(g.name))) || 0;
    const facts = await gameFacts([...new Set(top.map(idOf).filter(Boolean))]);
    const seen = new Set<number>();
    const story = top.filter((g) => {
      const id = idOf(g);
      return facts.get(id)?.kind === "story" && !seen.has(id) && !!seen.add(id);
    });
    const spare = new Map<FriendPlatform, number>();
    const picks = story.filter((g, i) => {
      const n = (spare.get(g.platform) || 0) + 1;
      spare.set(g.platform, n);
      return i < SHOWCASE + 3 || n <= 3;
    });
    const ids = picks.map(idOf);
    const F = ["artworks", "parent_game.artworks", "version_parent.artworks"]
      .flatMap((x) => ["image_id", "width", "height", "artwork_type", "alpha_channel"].map((f) => `${x}.${f}`))
      .join(",");
    const rows = ids.length ? await igdbQueued<ArtGame[]>("games", `fields cover.image_id,${F}; where id = (${ids.join(",")}); limit 50;`) : [];
    const art = new Map(rows.map((g) => [g.id, pickArt(g)]));
    const shown = picks.flatMap((g) => {
      const url = art.get(idOf(g));
      return url ? [{ name: g.name, minutes: g.minutes, platform: g.platform, art: url }] : [];
    });
    const first = shown.filter((g, i) => shown.findIndex((x) => x.platform === g.platform) === i);
    return [...first, ...shown.filter((g) => !first.includes(g))].slice(0, SHOWCASE).sort((a, b) => b.minutes - a.minutes);
  });
  return data;
}

export async function playerPlatform(me: string, uid: string, platform: FriendPlatform): Promise<PlayerPlatform> {
  const { d, detail } = await access(me, uid);
  if (!detail && PRIVATE_PLATFORMS.includes(platform)) throw fail(403, "friends_only");
  const data = await summary(uid, d, platform);
  return detail ? data : { ...data, list: null };
}
