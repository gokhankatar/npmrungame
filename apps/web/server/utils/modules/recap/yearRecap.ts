/**
 * Yıl özeti videosunun verisi: "Bu yıl bitirdiklerim" ay ay, kapaklar, oynama süreleri, %100'ler.
 *
 * Video tarayıcıda üretilir (canvas + WebAudio); sunucu yalnızca bu küçük veriyi hazırlar ve 10 dakika saklar.
 * Koşul: rozet seviyesi ≥ RECAP_MIN_LEVEL ve bu yıl ≥ RECAP_MIN_GAMES oyun. Görünür olduğu aralık: 15 – 31 Aralık.
 * Koşul ilk sağlandığında zile bir kez "Yıl özetin hazır" düşer (registered_users/{uid}/notifications/year_recap_{yıl}).
 */
import { levelFromXp } from "~/utils/badges/badges";
import { RECAP_MIN_GAMES, RECAP_MIN_LEVEL, recapOpen, recapYear } from "~/utils/recap/recapRules";
import type { RecapData, RecapGame } from "~/utils/recap/recapRules";
import type { FriendPlatform } from "~/utils/social/friendStatus";
import type { PlayerPlatformGame } from "~/utils/platforms/playerPlatform";
import { cached, cacheGet } from "../../infra/cache";
import { docCommit, docGet } from "../../infra/docStore";
import { getUser } from "../users/privateFields";
import { readGameList } from "../library/gameLists";
import { summary, SUMMARY_KEY } from "../library/playerPlatform";
import { portraitCovers } from "../library/portraitCovers";
import { nameToIgdb, normName } from "../library/timeToBeat";
import { gameKey, sameGame } from "~/utils/games/sameGame";

const YEAR_LIST = "target_2026_games" as const;
const PLATFORMS: FriendPlatform[] = ["steam", "psn", "xbox", "epic", "nintendo"];

async function libraryOf(uid: string, d: Record<string, any>, p: FriendPlatform): Promise<PlayerPlatformGame[]> {
  // Yerelde PSN / Xbox oturumu yenilenmez (gerçek oturumlar canlıyla ortak)
  if (import.meta.dev && (p === "psn" || p === "xbox")) return (await cacheGet<any>(SUMMARY_KEY(uid, p)).catch(() => null))?.list || [];
  return (await summary(uid, d, p).catch(() => null))?.list || [];
}

const dateOf = (data: Record<string, any>) => {
  const raw = data.completed_at || data.createdAt || data.added_at;
  const t = raw instanceof Date ? raw.getTime() : Date.parse(String(raw || ""));
  return Number.isFinite(t) ? t : 0;
};
const https = (u: unknown) => (/^https:\/\//.test(String(u || "")) ? String(u) : null);
/** Listedeki görsel zaten IGDB kapağıysa dikey kapak odur */
const igdbCover = (u: string | null) => (u && /images\.igdb\.com\/.*\/t_cover_/.test(u) ? u : null);
/** RAWG görselleri çok büyük (1–2 MB): videoya küçültülmüşü yeter */
const smaller = (u: string | null) => (u ? u.replace(/^https:\/\/media\.rawg\.io\/media\/(?!resize\/|crop\/)/, "https://media.rawg.io/media/resize/1280/-/") : null);

async function build(uid: string): Promise<RecapData> {
  const year = recapYear();
  const d = (await getUser(uid)) || {};
  const level = levelFromXp(Number(d.badgeXp) || 0).level;
  const rows = (await readGameList(uid, YEAR_LIST).catch(() => []))
    .map(({ data }) => ({ name: String(data.name || "").trim(), at: dateOf(data), wide: https(data.background_image), cover: https(data.cover_image) }))
    .filter((r) => r.name && new Date(r.at || Date.now()).getFullYear() === year)
    .sort((a, b) => a.at - b.at);

  // Aynı oyun iki kez eklenmişse ("Resident Evil Requiem" / "Resident Evil 9: Requiem") bir kez sayılır: aynı IGDB oyunu ya da aynı kapak
  const ids = await nameToIgdb(rows.map((r) => r.name)).catch(() => new Map<string, number>());
  const covers = await portraitCovers(rows.map((r) => r.name)).catch(() => new Map<string, string | null>());
  const seen = new Set<string>();
  const uniq = rows.filter((r) => {
    const keys = [ids.get(normName(r.name)) ? `i${ids.get(normName(r.name))}` : "", covers.get(r.name) || "", `n${normName(r.name)}`].filter(Boolean);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });

  const base = {
    year,
    need: { level: RECAP_MIN_LEVEL, games: RECAP_MIN_GAMES },
    have: { level, games: uniq.length },
    player: { name: String(d.displayName || d.username || "Oyuncu"), photo: https(d.avatarUrl) || https(d.photoURL) },
  };
  if (level < RECAP_MIN_LEVEL || uniq.length < RECAP_MIN_GAMES) return { ...base, eligible: false, games: [], totals: null };

  const libs = await Promise.all(PLATFORMS.map((p) => libraryOf(uid, d, p)));
  // Aynı oyun birden çok platformda olabilir: en uzun süre, en yüksek başarım yüzdesi alınır
  const lib = libs.flat().filter((g) => gameKey(g.name).length > 1);
  const games: RecapGame[] = uniq.map((r) => {
    const me = { name: r.name, igdbId: ids.get(normName(r.name)) || undefined };
    let m = 0;
    let full = false;
    let pct: number | null = null;
    for (const g of lib) {
      if (!sameGame(me, g)) continue;
      m = Math.max(m, g.minutes || 0);
      full ||= !!g.full;
      const p = g.full ? 100 : g.pct != null ? g.pct : g.total ? (g.got / g.total) * 100 : null;
      if (p != null && Number.isFinite(p)) pct = Math.max(pct ?? 0, Math.min(100, p));
    }
    return {
      name: r.name,
      month: r.at ? new Date(r.at).getMonth() : 11,
      cover: covers.get(r.name) || igdbCover(r.cover) || igdbCover(r.wide),
      wide: smaller(r.wide),
      minutes: Math.round(m),
      full,
      pct: pct == null ? null : Math.round(pct),
    };
  });
  const perMonth = Array.from({ length: 12 }, (_, m) => games.filter((g) => g.month === m).length);
  // Yılın oyunu: başarım yüzdesi ve oynama süresi birlikte (ikisi de yarı ağırlık). Yüzdesi bilinmeyen 0 sayılır.
  const maxMin = Math.max(1, ...games.map((g) => g.minutes));
  const score = (g: RecapGame) => 0.5 * ((g.pct ?? 0) / 100) + 0.5 * (g.minutes / maxMin);
  const top = games.filter((g) => g.minutes > 0 || (g.pct ?? 0) > 0).sort((a, b) => score(b) - score(a) || b.minutes - a.minutes)[0];
  return {
    ...base,
    eligible: true,
    games,
    totals: {
      games: games.length,
      hours: Math.round(games.reduce((s, g) => s + g.minutes, 0) / 60),
      full: games.filter((g) => g.full).length,
      topMonth: perMonth.indexOf(Math.max(...perMonth)),
      topGame: top ? top.name : null,
    },
  };
}

/** 10 dakika saklanır; fresh ile yeniden (oyun ekleyince video güncellensin) */
export async function yearRecap(uid: string, fresh = false): Promise<RecapData | null> {
  if (!recapOpen()) return null;
  const { data } = await cached(`recap:year:v3:${recapYear()}:${uid}`, 600, () => build(uid), { fresh });
  if (data.eligible) await notifyOnce(uid, data).catch(() => {});
  return data;
}

/** Koşul ilk sağlandığında bir kez zil bildirimi; sonraki güncellemelerde tekrar gitmez */
async function notifyOnce(uid: string, r: RecapData) {
  const path = `registered_users/${uid}/notifications/year_recap_${r.year}`;
  if (await docGet(path)) return;
  await docCommit([
    {
      type: "set",
      path,
      mustNotExist: true,
      data: { type: "year_recap", year: r.year, count: r.totals?.games || 0, fromUid: "", fromName: "npmrungame", fromPhoto: null, read: false, createdAtMs: Date.now() },
    },
  ]);
}
