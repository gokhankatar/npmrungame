/**
 * Otomatik oyun takibi (Keşfet başarım cron'u içinde, oyuncu başına TRACK_EVERY_MS'de bir).
 *
 * 1. Platformlardan son oynanan oyunlar ve toplam süreleri toplanır (cron'un zaten yaptığı
 *    isteklerden; PlayStation'da +1 istek, Epic/Nintendo'da Firestore sorgusu).
 * 2. Önceki ölçümle karşılaştırılır: süresi MIN_DELTA_MIN kadar artan oyun "aktif" sayılır.
 * 3. Aktif oyun "Şu an oynadıklarım"da yoksa (ve Bitirdiklerim'de de yoksa) eklenir.
 * 4. Listedeki oyunun süresi ana hikâye ortalamasına ulaştıysa Bitirdiklerim'e (ve bu yıla) eklenir.
 *
 * Güvenlik:
 * - Çift kayıt: otomatik kayıtlar sabit kimlikle (auto_<anahtar>) "yoksa yaz" koşuluyla yazılır.
 *   Sayfa (istemci) aynı kimliği transaction'la kullanır; aynı anda yazsalar bile ikincisi reddedilir.
 * - Yanlış eşleşme: kimliksiz platformlarda (PSN/Xbox/Epic/Nintendo) yalnızca birebir aynı ad eşleşir.
 * - Liste okumaları yalnızca o an oynanan oyun varken yapılır (boşta oyuncuya Firestore okuması yok).
 *
 * Durum: play_track_state/{uid} { v, at, snap: { "platform:anahtar": dakika } } (yalnızca sunucu).
 */
import { autoDocId, listItemKey } from "~/utils/autoListId";
import { userGamesPath } from "~/utils/channelOwnerGames";
import { evaluateCompletion, normName } from "~/utils/completion";
import { isNintendoDemoTitle } from "~/utils/isNintendoDemoTitle";
import { listHasGame } from "~/utils/sameGame";
import { extractSteamAppId } from "~/utils/steamMatch";
import { type AdminConfig, fsCommit, fsList, fsQueryGte, type WriteOp } from "./firestoreAdmin";
import { gameFacts, igdbCardGames, nameToIgdb, steamToIgdb } from "./timeToBeat";

export const TRACK_STATE_COLL = "play_track_state";
/** Oyuncu başına takip aralığı */
export const TRACK_EVERY_MS = 15 * 60 * 1000;
/** Bu kadar dakika artış olmadan oyun "oynanıyor" sayılmaz (kısa açıp kapatma) */
export const MIN_DELTA_MIN = 10;
/** İlk ölçümde (önceki yokken) bu kadar yakın zamanda oynananlar aktif sayılır */
const FIRST_SEEN_WINDOW_MS = 48 * 3600 * 1000;
/** Tek turda en fazla eklenen oyun */
const MAX_ADDS = 3;
/** Otomatik bitirme için ortalamanın dayandığı en az oyuncu sayısı (sayfayla aynı) */
const AUTO_MIN_SAMPLES = 2;
const IMPORT_DAYS = 3;

export type TrackPlatform = "steam" | "psn" | "xbox" | "epic" | "nintendo";
export type PlayedTitle = {
  platform: TrackPlatform;
  name: string;
  appId?: number;
  minutes: number | null;
  lastPlayedAt: number | null;
  ach?: { got: number; total: number } | null;
};
export type TrackState = { v: 1; at: number; snap: Record<string, number> };

export type TrackResult = {
  ran: boolean;
  active: number;
  added: string[];
  completed: string[];
  errors: string[];
  /** Yazılacak durum (değişmediyse null) */
  state: TrackState | null;
};

export const titleKey = (t: PlayedTitle) =>
  t.platform === "steam" && t.appId ? `steam:${t.appId}` : `${t.platform}:${normName(t.name).replace(/ /g, "_")}`;

export function readTrackState(raw: Record<string, any> | undefined | null): TrackState | null {
  if (!raw || raw.v !== 1 || typeof raw.snap !== "object") return null;
  return { v: 1, at: Number(raw.at) || 0, snap: raw.snap || {} };
}

/** Süresi artan (ya da ilk kez görülüp yakın zamanda oynanan) oyunlar. Saf: test edilir. */
export function findActive(
  titles: PlayedTitle[],
  prev: TrackState | null,
  now: number,
  steamNowAppId?: number | null
): PlayedTitle[] {
  return titles.filter((t) => {
    if (t.minutes == null || t.minutes < MIN_DELTA_MIN) return false;
    const before = prev?.snap[titleKey(t)];
    if (before != null) return t.minutes - before >= MIN_DELTA_MIN;
    const playingNow = t.platform === "steam" && !!steamNowAppId && t.appId === steamNowAppId;
    return playingNow || (t.lastPlayedAt != null && now - t.lastPlayedAt <= FIRST_SEEN_WINDOW_MS);
  });
}

export function snapshotOf(titles: PlayedTitle[]): Record<string, number> {
  const snap: Record<string, number> = {};
  for (const t of titles) if (t.minutes != null) snap[titleKey(t)] = Math.max(snap[titleKey(t)] ?? 0, t.minutes);
  return snap;
}

const sameSnap = (a: Record<string, number>, b: Record<string, number>) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

/** Listedeki oyunun eşleştiği platform kayıtları (Steam: appId/IGDB, diğerleri: birebir ad) */
export function titlesForItem(
  item: Record<string, any>,
  titles: PlayedTitle[],
  steamMap: Map<number, number>,
  igdbName?: string
): PlayedTitle[] {
  const itemApp = extractSteamAppId(item) || Number(String(item?.id ?? "").match(/^steam_(\d+)$/)?.[1] || 0);
  const itemIgdb = /^\d+$/.test(String(item?.id ?? "")) ? Number(item.id) : 0;
  const names = new Set([normName(String(item?.name || "")), normName(igdbName || "")].filter(Boolean));
  return titles.filter((t) => {
    if (t.platform === "steam") {
      if (!t.appId) return false;
      return (itemApp > 0 && t.appId === itemApp) || (itemIgdb > 0 && steamMap.get(t.appId) === itemIgdb);
    }
    return names.has(normName(t.name));
  });
}

// ---------------------------------------------------------------- Epic / Nintendo

/** Masaüstü senkronu / içe aktarma: son IMPORT_DAYS günde oynananlar (yalnızca bunlar okunur) */
export async function importTitles(uid: string, cfg: AdminConfig, now: number): Promise<PlayedTitle[]> {
  const since = new Date(now - IMPORT_DAYS * 86_400_000).toISOString().slice(0, 10);
  const out: PlayedTitle[] = [];
  for (const platform of ["epic", "nintendo"] as const) {
    const rows = await fsQueryGte(`user_platform_games/${uid}/${platform}`, "lastPlayedDate", since, 40, cfg).catch(() => []);
    for (const r of rows) {
      const d = r.data || {};
      const name = String(d.title || "").trim();
      if (!name || (platform === "nintendo" && isNintendoDemoTitle(name))) continue;
      const sec = typeof d.playtimeSeconds === "number" ? d.playtimeSeconds : null;
      const last = Date.parse(String(d.lastPlayedDate || ""));
      const total = Number(d.achievements?.total) || 0;
      out.push({
        platform,
        name,
        minutes: sec == null ? null : Math.round(sec / 60),
        lastPlayedAt: Number.isFinite(last) ? last : null,
        ach: total > 0 ? { got: Math.min(Number(d.achievements?.unlocked) || 0, total), total } : null,
      });
    }
  }
  // Aynı oyun birden fazla kayıtta (manuel + senkron): en yüksek süre
  const best = new Map<string, PlayedTitle>();
  for (const t of out) {
    const k = titleKey(t);
    const cur = best.get(k);
    if (!cur || (t.minutes ?? -1) > (cur.minutes ?? -1)) best.set(k, t);
  }
  return [...best.values()];
}

// ---------------------------------------------------------------- yazma

const listPath = (uid: string, key: "current_games" | "completed_games" | "target_2026_games") =>
  userGamesPath(uid, key).join("/");

const randomId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

function activityOp(uid: string, entry: { type: string; title: string; gameName: string; cover: string | null; isPublic: boolean }, now: number): WriteOp {
  return {
    type: "set",
    path: `registered_users/${uid}/activity/${randomId()}`,
    data: { ...entry, createdAt: new Date(now), createdAtMs: now },
    mustNotExist: true,
  };
}

/** "Yoksa yaz": belge zaten varsa (başka yazıcı önce davrandı) false döner */
async function createOnce(path: string, data: Record<string, unknown>, cfg: AdminConfig, extra: WriteOp[] = []) {
  try {
    await fsCommit([{ type: "set", path, data, mustNotExist: true }, ...extra], cfg);
    return true;
  } catch {
    return false;
  }
}

const coverOf = (g: Record<string, any>) =>
  String(g?.cover_image || g?.background_image || g?.headerUrl || "") || null;

// ---------------------------------------------------------------- ana akış

export async function trackUserPlay(opts: {
  uid: string;
  user: Record<string, any>;
  titles: PlayedTitle[];
  prev: TrackState | null;
  steamNowAppId?: number | null;
  cfg: AdminConfig;
  now: number;
}): Promise<TrackResult> {
  const { uid, user, titles, prev, cfg, now } = opts;
  const result: TrackResult = { ran: true, active: 0, added: [], completed: [], errors: [], state: null };
  const snap = snapshotOf(titles);
  const nextState: TrackState = { v: 1, at: now, snap: { ...(prev?.snap || {}), ...snap } };
  // Durumu yalnızca ölçüm değiştiyse yaz (boşta oyuncuya yazma yok); "at" ise her turda gerekir
  result.state = nextState;

  const active = findActive(titles, prev, now, opts.steamNowAppId);
  result.active = active.length;
  if (!active.length) {
    if (prev && sameSnap(prev.snap, nextState.snap)) result.state = { ...prev, at: now };
    return result;
  }

  const isPublic = Boolean(user.activityPublic);
  const current = await fsList(listPath(uid, "current_games"), [], cfg).catch(() => null);
  if (!current) {
    result.errors.push("current_read");
    return result;
  }
  const currentItems: Record<string, any>[] = current.map((d) => ({ ...d.data, firestoreId: d.id }));

  // Steam eşleşmeleri (kimlikle) ve listedeki oyunların IGDB adları (ad eşleşmesi için)
  const steamApps = titles.filter((t) => t.platform === "steam" && t.appId).map((t) => t.appId!);
  const steamMap = await steamToIgdb(steamApps).catch(() => new Map<number, number>());
  const itemIgdbIds = currentItems.map((i) => (/^\d+$/.test(String(i.id ?? "")) ? Number(i.id) : 0)).filter((x) => x > 0);
  for (const i of currentItems) {
    const app = extractSteamAppId(i) || Number(String(i.id ?? "").match(/^steam_(\d+)$/)?.[1] || 0);
    if (app && steamMap.has(app)) itemIgdbIds.push(steamMap.get(app)!);
  }
  const facts = await gameFacts(itemIgdbIds).catch(() => new Map());

  const igdbOfItem = (i: Record<string, any>) => {
    if (/^\d+$/.test(String(i.id ?? ""))) return Number(i.id);
    const app = extractSteamAppId(i) || Number(String(i.id ?? "").match(/^steam_(\d+)$/)?.[1] || 0);
    return (app && steamMap.get(app)) || 0;
  };

  // ---- Bitirme: listedeki oyunlardan aktif olanlara bakılır
  const activeKeys = new Set(active.map(titleKey));
  const toComplete: { item: Record<string, any>; source: "time" | "all_achievements" }[] = [];
  for (const item of currentItems) {
    const f = facts.get(igdbOfItem(item)) || null;
    const matched = titlesForItem(item, titles, steamMap, f?.name);
    if (!matched.some((t) => activeKeys.has(titleKey(t)))) continue;
    // Platformlar arası süre toplanmaz: en çok oynanan platform esas
    const best = matched.reduce<PlayedTitle | null>((b, t) => (!b || (t.minutes ?? -1) > (b.minutes ?? -1) ? t : b), null);
    if (!best || !f) continue;
    const r = evaluateCompletion({ minutes: best.minutes, ttb: f.ttb, kind: f.kind, ach: best.ach || null });
    if (r.allAchievements) toComplete.push({ item, source: "all_achievements" });
    else if ((r.ratios.main ?? 0) >= 1 && (f.ttb?.count || 0) >= AUTO_MIN_SAMPLES) toComplete.push({ item, source: "time" });
  }

  // ---- Ekleme: aktif olup listede olmayanlar
  const unlisted = active.filter((t) => !currentItems.some((i) => titlesForItem(i, [t], steamMap, facts.get(igdbOfItem(i))?.name).length));

  if (!toComplete.length && !unlisted.length) return result;

  const completed = await fsList(listPath(uid, "completed_games"), ["id", "name", "steamAppId", "steam_appid"], cfg).catch(() => null);
  if (!completed) {
    result.errors.push("completed_read");
    return result;
  }
  const doneItems = completed.map((d) => d.data);

  // Bitirdiklerim'e ekle (+ bu yıl)
  if (toComplete.length) {
    const year = await fsList(listPath(uid, "target_2026_games"), ["id", "name", "steamAppId", "steam_appid"], cfg).catch(() => []);
    const yearItems = year.map((d) => d.data);
    for (const { item, source } of toComplete) {
      if (listHasGame(doneItems, item)) continue;
      const docId = autoDocId(listItemKey(item));
      if (!docId) continue; // kimliksiz oyun otomatik bitirilmez (çift kayıt güvencesi yok)
      const { firestoreId: _f, keepPlayingAt: _k, ...rest } = item;
      const payload = {
        ...rest,
        createdAt: new Date(now),
        completed_at: new Date(now).toISOString(),
        completionSource: source,
        autoCompleted: true,
      };
      const wrote = await createOnce(`${listPath(uid, "completed_games")}/${docId}`, payload, cfg, [
        activityOp(uid, { type: "completed", title: "Oyun bitirildi", gameName: String(item.name || ""), cover: coverOf(item), isPublic }, now),
      ]);
      doneItems.push(payload);
      if (!wrote) continue;
      result.completed.push(String(item.name || docId));
      if (!listHasGame(yearItems, item)) {
        await createOnce(`${listPath(uid, "target_2026_games")}/${docId}`, payload, cfg);
        yearItems.push(payload);
      }
    }
  }

  // Şu an oynadıklarım'a ekle
  if (unlisted.length) {
    const named = unlisted.filter((t) => t.platform !== "steam").map((t) => t.name);
    const byName = named.length ? await nameToIgdb(named).catch(() => new Map<string, number>()) : new Map<string, number>();
    const picks: { title: PlayedTitle; igdbId: number }[] = [];
    for (const t of unlisted) {
      const igdbId = t.platform === "steam" ? steamMap.get(t.appId || 0) || 0 : byName.get(normName(t.name)) || 0;
      if (!igdbId || picks.some((p) => p.igdbId === igdbId)) continue; // eşleşme yoksa ekleme yok
      picks.push({ title: t, igdbId });
      if (picks.length >= MAX_ADDS) break;
    }
    const cards = picks.length ? await igdbCardGames(picks.map((p) => p.igdbId)) : new Map();
    for (const { title, igdbId } of picks) {
      const card = cards.get(igdbId);
      if (!card) continue;
      const item: Record<string, any> = {
        ...card,
        ...(title.platform === "steam" && title.appId ? { steamAppId: title.appId } : {}),
      };
      if (listHasGame(doneItems, item) || listHasGame(currentItems, item)) continue;
      // Steam oyununda kimlik, sayfadaki "Şu an oynadıklarıma ekle" ile aynı (auto_steam_<appId>)
      const docId = autoDocId(title.platform === "steam" && title.appId ? `steam_${title.appId}` : String(igdbId));
      const payload = { ...item, source: "auto_track", autoAdded: true, trackedPlatform: title.platform, createdAt: new Date(now) };
      const wrote = await createOnce(`${listPath(uid, "current_games")}/${docId}`, payload, cfg, [
        activityOp(uid, { type: "playing_add", title: "Şu an oynadıklarıma eklendi", gameName: String(item.name || ""), cover: coverOf(item), isPublic }, now),
      ]);
      currentItems.push(payload);
      if (wrote) result.added.push(String(item.name || docId));
    }
  }
  return result;
}
