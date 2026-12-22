/** Hangi oyunlara quiz hazırlansın: oyuncuların en çok oynadığı, quize uygun oyunlar. Soruları apps/api üretir */
import { cacheGet, cacheSet } from "../../infra/cache";
import { docList } from "../../infra/docStore";
import { steamHeaderUrl } from "../../integrations/steam/steamApi";

export type QuizTarget = { appId: number; name: string; header: string };
/** Yönetim sayfasında önerilen aday sayısı */
const TARGETS_KEEP = 30;
const TARGETS_KEY = "quiz:targets:v5";
const TARGETS_TTL = 24 * 60 * 60;
const STORE_TTL = 30 * 24 * 60 * 60;
/** Mağazaya en fazla bu kadar aday sorulur (Steam sınırı: 5 dakikada ~200 istek) */
const CANDIDATES_MAX = 60;
/** Oyuncu başına sayılan en fazla saat: bir kişinin 2000 saati listeyi belirlemesin */
const HOURS_CAP = 100;
/** Kaç başarım 100 saate denk */
const ACHIEVEMENTS_FULL = 50;

/** "Grand Theft Auto V Legacy" → "Grand Theft Auto V" (Wikipedia'daki ad) */
export const cleanName = (name: string) =>
  name
    .replace(/[™®©]/g, "")
    .replace(/[\s:–—-]+(legacy|enhanced|definitive edition|game of the year edition|goty( edition)?|complete edition|deluxe edition|ultimate edition|director'?s cut|remastered)$/i, "")
    .trim();

/** Steam etiketinde "tek oyunculu" geçse de sürekli değişen servis oyunları: Warframe, War Thunder, Rainbow Six Siege */
const SERVICE_GAMES = new Set([230410, 236390, 359550]);
const SINGLE_PLAYER = 2;
const STORY_GENRES = ["1", "2", "3", "25"]; // aksiyon, strateji, rol yapma, macera
const SKIP_GENRES = ["9", "18"]; // yarış, spor

type StoreInfo = { name: string; ok: boolean; year: number; reviews: number };

/** Yeni ve çok bilinen oyun öne geçer; eski ya da az bilinen oyun ancak çok oynanıyorsa kalır */
export function gameWeight(i: { year: number; reviews: number }, thisYear = new Date().getFullYear()) {
  const age = i.year ? thisYear - i.year : 10;
  const fresh = age <= 3 ? 2 : age <= 6 ? 1.3 : age <= 8 ? 0.8 : 0.3;
  const known = i.reviews >= 100_000 ? 1 : i.reviews >= 30_000 ? 0.7 : 0.4;
  return fresh * known;
}

/** Quize uygun mu: tek oyunculu modu olan, hikâye/mekanik sorusu çıkabilecek oyun */
export function quizFriendly(d: { type?: string; categories?: { id: number }[]; genres?: { id: string }[] }, appId = 0) {
  const genres = (d.genres || []).map((g) => String(g.id));
  return (
    d.type === "game" &&
    !SERVICE_GAMES.has(appId) &&
    (d.categories || []).some((c) => Number(c.id) === SINGLE_PLAYER) &&
    genres.some((g) => STORY_GENRES.includes(g)) &&
    !genres.some((g) => SKIP_GENRES.includes(g))
  );
}

export async function storeInfo(appId: number): Promise<StoreInfo | null> {
  const key = `quiz:store:v2:${appId}`;
  const hit = await cacheGet<StoreInfo>(key);
  if (hit) return hit;
  try {
    const r = await $fetch<Record<string, { success?: boolean; data?: any }>>(
      "https://store.steampowered.com/api/appdetails",
      { query: { appids: appId, l: "english" }, timeout: 6_000, retry: 0 }
    );
    const row = r?.[String(appId)];
    if (!row) return null;
    const info: StoreInfo = {
      name: String(row.data?.name || ""),
      ok: !!row.success && quizFriendly(row.data || {}, appId),
      year: Number(String(row.data?.release_date?.date || "").match(/\b(19|20)\d{2}\b/)?.[0]) || 0,
      reviews: Number(row.data?.recommendations?.total) || 0,
    };
    await cacheSet(key, info, STORE_TTL);
    return info;
  } catch {
    return null; // geçici hata: saklanmaz, sonraki turda yeniden sorulur
  }
}

/** Oyuncuların saat + başarım toplamına göre oyunlar (sıralama cron'unun sakladığı veri; ek Steam isteği yok) */
export function rankGames(players: Record<string, unknown>[]): { appId: number; score: number }[] {
  const score = new Map<number, number>();
  for (const steam of players) {
    for (const [id, st] of Object.entries(steam)) {
      if (!Array.isArray(st)) continue;
      const hours = Math.min(HOURS_CAP, (Number(st[0]) || 0) / 60);
      const achievements = Math.min(ACHIEVEMENTS_FULL, Number(st[1]) || 0);
      const add = hours / HOURS_CAP + achievements / ACHIEVEMENTS_FULL;
      if (add > 0) score.set(Number(id), (score.get(Number(id)) || 0) + add);
    }
  }
  return [...score].sort((a, b) => b[1] - a[1]).map(([appId, score]) => ({ appId, score }));
}

/** Quiz hazırlanacak oyunlar, önemliden önemsize (günde bir yeniden hesaplanır) */
export async function quizTargets(): Promise<QuizTarget[]> {
  const hit = await cacheGet<QuizTarget[]>(TARGETS_KEY);
  if (hit) return hit;
  const docs = await docList("rank_scan_state", ["steam"]);
  const games = rankGames(docs.map((d) => (d.data.steam && typeof d.data.steam === "object" ? d.data.steam : {}))).slice(0, CANDIDATES_MAX);
  const found: (QuizTarget & { score: number })[] = [];
  let failed = false;
  for (let i = 0; i < games.length; i += 6) {
    const group = games.slice(i, i + 6);
    const infos = await Promise.all(group.map((g) => storeInfo(g.appId)));
    infos.forEach((info, j) => {
      const { appId, score } = group[j]!;
      if (!info) failed = true;
      else if (info.ok && info.name) {
        found.push({ appId, name: cleanName(info.name), header: steamHeaderUrl(appId), score: Math.sqrt(score) * gameWeight(info) });
      }
    });
  }
  const list: QuizTarget[] = found
    .sort((a, b) => b.score - a.score)
    .slice(0, TARGETS_KEEP)
    .map(({ score: _, ...t }) => t);
  if (list.length) await cacheSet(TARGETS_KEY, list, failed ? 10 * 60 : TARGETS_TTL);
  return list;
}
