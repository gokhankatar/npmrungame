/**
 * Yıl özeti videosunun verisi: "Bu yıl bitirdiklerim" ay ay, kapaklar, oynama süreleri, %100'ler.
 *
 * Video tarayıcıda üretilir (canvas + WebAudio); sunucu yalnızca bu küçük veriyi hazırlar ve 10 dakika saklar.
 * Koşul: rozet seviyesi ≥ RECAP_MIN_LEVEL ve bu yıl ≥ RECAP_MIN_GAMES oyun. Görünür olduğu aralık: 15 Aralık – 31 Ocak.
 * Koşul ilk sağlandığında zile bir kez "Yıl özetin hazır" düşer (registered_users/{uid}/notifications/year_recap_{yıl}).
 */
import { levelFromXp } from "~/utils/badges/badges";
import { RECAP_MIN_GAMES, RECAP_MIN_LEVEL, RECAP_YEAR, recapOpen } from "~/utils/recap/recapRules";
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
  const d = (await getUser(uid)) || {};
  const level = levelFromXp(Number(d.badgeXp) || 0).level;
  const rows = (await readGameList(uid, YEAR_LIST).catch(() => []))
    .map(({ data }) => ({ name: String(data.name || "").trim(), at: dateOf(data), wide: https(data.background_image), cover: https(data.cover_image) }))
    .filter((r) => r.name && new Date(r.at || Date.now()).getFullYear() === RECAP_YEAR)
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
    year: RECAP_YEAR,
    need: { level: RECAP_MIN_LEVEL, games: RECAP_MIN_GAMES },
    have: { level, games: uniq.length },
    player: { name: String(d.displayName || d.username || "Oyuncu"), photo: https(d.avatarUrl) || https(d.photoURL) },
  };
  if (level < RECAP_MIN_LEVEL || uniq.length < RECAP_MIN_GAMES) return { ...base, eligible: false, games: [], totals: null };

  const libs = await Promise.all(PLATFORMS.map((p) => libraryOf(uid, d, p)));
  const best = new Map<string, { m: number; full: boolean }>();
  for (const g of libs.flat()) {
    const k = normName(g.name);
    if (k.length < 2) continue;
    const cur = best.get(k);
    best.set(k, { m: Math.max(cur?.m || 0, g.minutes || 0), full: !!cur?.full || !!g.full });
  }
  const games: RecapGame[] = uniq.map((r) => {
    const p = best.get(normName(r.name));
    return {
      name: r.name,
      month: r.at ? new Date(r.at).getMonth() : 11,
      cover: covers.get(r.name) || igdbCover(r.cover) || igdbCover(r.wide),
      wide: smaller(r.wide),
      minutes: Math.round(p?.m || 0),
      full: !!p?.full,
    };
  });
  const perMonth = Array.from({ length: 12 }, (_, m) => games.filter((g) => g.month === m).length);
  const top = [...games].sort((a, b) => b.minutes - a.minutes)[0];
  return {
    ...base,
    eligible: true,
    games,
    totals: {
      games: games.length,
      hours: Math.round(games.reduce((s, g) => s + g.minutes, 0) / 60),
      full: games.filter((g) => g.full).length,
      topMonth: perMonth.indexOf(Math.max(...perMonth)),
      topGame: top && top.minutes > 0 ? top.name : null,
    },
  };
}

/** 10 dakika saklanır; fresh ile yeniden (oyun ekleyince video güncellensin) */
export async function yearRecap(uid: string, fresh = false): Promise<RecapData | null> {
  if (!recapOpen()) return null;
  const { data } = await cached(`recap:year:v2:${RECAP_YEAR}:${uid}`, 600, () => build(uid), { fresh });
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
