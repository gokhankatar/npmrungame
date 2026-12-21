/**
 * Bitirdiği halde "Bitirdiklerim"de olmayan oyunlar (geç katılan ya da platformu sonradan bağlayan oyuncu).
 *
 * Otomatik takip yalnızca o an oynanan oyuna bakar; eskiden bitirilenleri bu tarama bulur ve özet sayfası
 * "listene ekleyelim mi?" diye sorar. Karar takip cron'uyla aynı kurallarla verilir:
 * - Tüm başarımlar / platin: bitmiş.
 * - Ayarda "süre + başarım" seçiliyse ve oyunun bitiş başarımı biliniyorsa karar odur (Steam, PSN, Xbox).
 * - Yoksa oynama süresi ana hikâye ortalamasına (en az AUTO_MIN_SAMPLES oyuncu verisiyle) ulaşmış olmalı.
 * Sonu olmayan oyunlar (çok oyunculu, servis, spor; bkz. endlessGames) hiç önerilmez.
 *
 * Bitirme tarihi geçmişe yazılır, oyun listenin başına "yeni bitirilmiş" gibi düşmez:
 * bitiş başarımının tarihi → son açılan başarım / kupa → son oynama. Hiçbiri bilinmiyorsa oyun önerilmez.
 *
 * Kütüphane, profil sayfasının saklı platform özetinden okunur (summary): ek platform isteği çoğunlukla yok.
 */
import { evaluateCompletion } from "~/utils/games/completion";
import { autoDocId } from "~/utils/games/autoListId";
import { listHasGame } from "~/utils/games/sameGame";
import type { FriendPlatform } from "~/utils/social/friendStatus";
import type { PlayerPlatformGame } from "~/utils/platforms/playerPlatform";
import { cached, cacheGet, cacheSet } from "../../infra/cache";
import type { FinaleState } from "../achievements/finaleAchievement";
import { finaleStates, type FinaleWant } from "../achievements/finaleCheck";
import { steamGet } from "../../integrations/steam/steamApi";
import { getUser } from "../users/privateFields";
import { createListItem, readGameList } from "./gameLists";
import { summary, SUMMARY_KEY } from "./playerPlatform";
import { gameFacts, igdbCardGames } from "./timeToBeat";
import { isEndless, loadEndless } from "./endlessConfig";

const PLATFORMS: FriendPlatform[] = ["steam", "psn", "xbox", "epic", "nintendo"];
/** Bitiş başarımı bilinen platformlar */
const FINALE_PLATFORMS: FriendPlatform[] = ["steam", "psn", "xbox"];
const AUTO_MIN_SAMPLES = 2;
/** Bitiş başarımına bakılacak en düşük süre oranı (hızlı bitirenler) */
const FINALE_MIN_PCT = 50;
const MIN_MINUTES = 60;
export const FINISHED_MAX = 300;
const TTL_SEC = 6 * 3600;
const YEAR_LIST = "target_2026_games" as const;

export type FinishedSource = "all_achievements" | "finale" | "time";
export type FinishedCandidate = {
  igdbId: number;
  name: string;
  cover: string | null;
  platform: FriendPlatform;
  minutes: number;
  mainH: number | null;
  source: FinishedSource;
  /** Tahmini bitirme anı (ms): bitiş başarımı → son başarım → son oynama */
  at: number;
  steamAppId?: number;
};
export type FinishedScan = { items: FinishedCandidate[]; useAchievements: boolean; at: number };

const scanKey = (uid: string) => `finished:sync:v3:${uid}`;

type Row = PlayerPlatformGame & { platform: FriendPlatform; igdbId: number };

/** Yerelde PSN / Xbox oturumu yenilenmez (gerçek oturumlar canlıyla ortak): yalnızca saklı özet okunur */
async function libraryOf(uid: string, d: Record<string, any>, p: FriendPlatform) {
  if (import.meta.dev && (p === "psn" || p === "xbox")) return cacheGet<any>(SUMMARY_KEY(uid, p)).catch(() => null);
  return summary(uid, d, p).catch(() => null);
}

/** Steam'de son açılan başarımın anı (ms). Süre değişmedikçe aynı kalır: oynama süresiyle saklanır */
async function steamLastUnlock(steamId: string, appId: number, minutes: number): Promise<number | null> {
  const { data } = await cached(`finished:steamlast:v1:${steamId}:${appId}:${minutes}`, 30 * 86400, async () => {
    const r = await steamGet<{ playerstats?: { achievements?: { achieved: number; unlocktime: number }[] } }>(
      "/ISteamUserStats/GetPlayerAchievements/v0001/",
      { steamid: steamId, appid: appId }
    ).catch(() => null);
    const t = (r?.playerstats?.achievements || []).reduce((m, a) => (a.achieved === 1 ? Math.max(m, a.unlocktime || 0) : m), 0);
    return t > 0 ? t * 1000 : 0;
  });
  return data || null;
}

async function mapPool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++]!).catch(() => {});
  }));
}

async function cardsOf(ids: number[]) {
  const out = new Map<number, Record<string, any>>();
  // IGDB tek istekte en fazla 50 oyun döner
  for (let i = 0; i < ids.length; i += 50) {
    for (const [k, v] of await igdbCardGames(ids.slice(i, i + 50)).catch(() => new Map())) out.set(k, v);
  }
  return out;
}

async function scan(uid: string): Promise<FinishedScan> {
  const d = await getUser(uid);
  if (!d) return { items: [], useAchievements: false, at: Date.now() };
  const useAch = Boolean(d.completionUseAchievements);
  await loadEndless();
  const steamId = /^\d{17}$/.test(String(d.steamId || "").trim()) ? String(d.steamId).trim() : "";
  const [done, ...libs] = await Promise.all([
    readGameList(uid, "completed_games").then((r) => r.map((x) => x.data)),
    ...PLATFORMS.map((p) => libraryOf(uid, d, p)),
  ]);

  // Oyun başına en çok oynanan platform kaydı (platformlar arası süre toplanmaz)
  const best = new Map<number, Row>();
  libs.forEach((lib, i) => {
    for (const g of (lib?.list || []) as PlayerPlatformGame[]) {
      if (!g.igdbId || g.minutes < MIN_MINUTES || isEndless(g.name)) continue;
      const row: Row = { ...g, igdbId: g.igdbId, platform: PLATFORMS[i]! };
      const cur = best.get(g.igdbId);
      // Tüm başarımlı kayıt her zaman önce
      if (!cur || (row.full && !cur.full) || (row.full === cur.full && row.minutes > cur.minutes)) best.set(g.igdbId, row);
    }
  });
  const pool = [...best.values()].filter((g) => !listHasGame(done, { id: g.igdbId, name: g.name, ...(g.appId ? { steamAppId: g.appId } : {}) }));
  if (!pool.length) return { items: [], useAchievements: useAch, at: Date.now() };

  const facts = await gameFacts(pool.map((g) => g.igdbId)).catch(() => new Map() as Awaited<ReturnType<typeof gameFacts>>);
  type Judged = { g: Row; source: FinishedSource; at: number | null; mainH: number | null };
  const judged: Judged[] = [];
  const finaleAsk: { g: Row; timeDone: boolean; mainH: number | null }[] = [];

  for (const g of pool) {
    const f = facts.get(g.igdbId);
    if (!f || f.kind === "endless" || isEndless(f.name)) continue;
    const r = evaluateCompletion({ minutes: g.minutes, ttb: f.ttb, kind: f.kind, ach: g.total ? { got: g.got, total: g.total } : null });
    const mainH = f.ttb?.main ?? null;
    if (g.full || r.allAchievements) {
      judged.push({ g, source: "all_achievements", at: null, mainH });
      continue;
    }
    const ratio = r.ratios.main ?? 0;
    const timeDone = ratio >= 1 && (f.ttb?.count || 0) >= AUTO_MIN_SAMPLES;
    if (useAch && FINALE_PLATFORMS.includes(g.platform) && ratio * 100 >= FINALE_MIN_PCT) finaleAsk.push({ g, timeDone, mainH });
    else if (timeDone) judged.push({ g, source: "time", at: null, mainH });
  }

  // Bitiş başarımı: biliniyorsa karar odur, bilinmiyorsa / okunamadıysa süreye düşülür
  if (finaleAsk.length) {
    const wants: FinaleWant[] = finaleAsk
      // Yerelde PSN / Xbox oturumuna dokunulmaz
      .filter(({ g }) => !import.meta.dev || g.platform === "steam")
      .map(({ g }) => ({
        key: String(g.igdbId),
        name: g.name,
        min: g.minutes,
        ...(g.platform === "steam" && g.appId ? { steam: g.appId } : {}),
        ...(g.platform === "psn" ? { psn: g.name } : {}),
        ...(g.platform === "xbox" ? { xbox: g.name } : {}),
      }));
    const states: Record<string, FinaleState> = wants.length ? await finaleStates(uid, wants).catch(() => ({})) : {};
    for (const { g, timeDone, mainH } of finaleAsk) {
      const s = states[String(g.igdbId)];
      if (s?.done) judged.push({ g, source: "finale", at: s.at || null, mainH });
      else if (s?.known) continue; // sonu belli ve alınmamış: bitmemiş
      else if (timeDone) judged.push({ g, source: "time", at: null, mainH });
    }
  }

  // Bitirme tarihi: Steam'de son açılan başarım oyun oyun okunur (saklı)
  const steamNeed = judged.filter((j) => !j.at && j.g.platform === "steam" && j.g.appId && steamId && j.g.got > 0);
  await mapPool(steamNeed, 5, async (j) => {
    j.at = await steamLastUnlock(steamId, j.g.appId!, j.g.minutes);
  });
  for (const j of judged) j.at ||= j.g.lastAchAt || j.g.lastPlayedAt || null;

  const dated = judged.filter((j): j is Judged & { at: number } => !!j.at).sort((a, b) => b.at - a.at).slice(0, FINISHED_MAX);
  const cards = await cardsOf(dated.map((j) => j.g.igdbId));
  // Platform adı farklı yazılabilir (PSN "Δ", Türkçe başlık): IGDB adı ve slug'ıyla listede bir daha bakılır
  const slugs = new Set(done.map((d) => String(d?.slug || "")).filter(Boolean));
  const listed = (c: Record<string, any> | undefined) => !!c && ((!!c.slug && slugs.has(String(c.slug))) || listHasGame(done, { name: c.name }));
  const items = dated.filter(({ g }) => !listed(cards.get(g.igdbId))).map(({ g, source, at, mainH }): FinishedCandidate => {
    const c = cards.get(g.igdbId);
    return {
      igdbId: g.igdbId,
      name: String(c?.name || g.name),
      cover: String(c?.cover_image || c?.background_image || g.image || "") || null,
      platform: g.platform,
      minutes: g.minutes,
      mainH,
      source,
      at,
      ...(g.appId ? { steamAppId: g.appId } : {}),
    };
  });
  return { items, useAchievements: useAch, at: Date.now() };
}

/** Saklı tarama (6 saat); fresh ile yeniden. Saklı sonuç her okunuşta güncel listeyle süzülür:
 * oyun başka bir sayfadan ya da elle eklenmiş olabilir */
export async function finishedCandidates(uid: string, fresh = false): Promise<FinishedScan> {
  const { data } = await cached(scanKey(uid), TTL_SEC, () => scan(uid), { fresh });
  if (!data.items.length) return data;
  const done = await readGameList(uid, "completed_games").then((r) => r.map((x) => x.data)).catch(() => null);
  if (!done) return data;
  const items = data.items.filter((i) => !listHasGame(done, { id: i.igdbId, name: i.name, ...(i.steamAppId ? { steamAppId: i.steamAppId } : {}) }));
  return items.length === data.items.length ? data : { ...data, items };
}

/** Seçilen oyunları Bitirdiklerim'e yazar. Karar ve tarih sunucudaki taramadan gelir; tarayıcının söylediği kimlik yalnızca seçimdir. */
export async function syncFinished(uid: string, ids: number[]): Promise<{ added: string[] }> {
  const scanned = await finishedCandidates(uid);
  const { items } = scanned;
  const want = new Set(ids);
  const picks = items.filter((i) => want.has(i.igdbId));
  if (!picks.length) return { added: [] };

  const [done, year, cards] = await Promise.all([
    readGameList(uid, "completed_games").then((r) => r.map((x) => x.data)),
    readGameList(uid, YEAR_LIST).then((r) => r.map((x) => x.data)).catch(() => [] as Record<string, any>[]),
    cardsOf(picks.map((p) => p.igdbId)),
  ]);
  const thisYear = new Date().getFullYear();
  const added: string[] = [];
  for (const p of picks) {
    const card = cards.get(p.igdbId);
    if (!card) continue;
    const item: Record<string, any> = { ...card, ...(p.steamAppId ? { steamAppId: p.steamAppId } : {}) };
    if (listHasGame(done, item)) continue;
    const docId = autoDocId(String(p.igdbId));
    // Eklenme anı (api'ye at ile) da bitirme anı: liste sırası ve yıl hesabı gerçek tarihe göre olsun
    const payload = {
      ...item,
      completed_at: new Date(p.at).toISOString(),
      completionSource: p.source,
      autoCompleted: true,
      source: "finished_sync",
      trackedPlatform: p.platform,
    };
    // Geçmişe dönük toplu ekleme: akışa etkinlik yazılmaz (arkadaşların akışı dolmasın)
    const wrote = await createListItem(uid, "completed_games", docId, payload, [], p.at);
    done.push(payload);
    if (!wrote) continue;
    added.push(String(item.name || p.name));
    // "Bu yıl bitirdiklerim": yalnızca bu yıl bitirildiyse
    if (new Date(p.at).getFullYear() === thisYear && !listHasGame(year, item)) {
      await createListItem(uid, YEAR_LIST, docId, payload, [], p.at);
      year.push(payload);
    }
  }
  // Sayfa oyunları gruplar halinde yollar: tarama yeniden yapılmaz, eklenenler saklı sonuçtan düşer
  await cacheSet(scanKey(uid), { ...scanned, items: items.filter((i) => !want.has(i.igdbId)) }, TTL_SEC).catch(() => {});
  return { added };
}
