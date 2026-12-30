/** "Oyuncuları keşfet" ve profildeki ortak noktalar: ortak tipler ve hesap. Sunucu da kullanır, burada tt yok. */

export const PLAYER_TABS = ["sana-ozel", "ortak", "en-iyiler", "yeni", "ortak-arayan"] as const;
export type PlayerTab = (typeof PLAYER_TABS)[number];
/** Giriş yapmadan açılabilenler (ilanlar yalnızca üyelere açık) */
export const GUEST_TABS: PlayerTab[] = ["en-iyiler", "yeni"];
export const PLAYER_PLATFORMS = ["steam", "psn", "xbox"] as const;
export type PlayerPlatform = (typeof PLAYER_PLATFORMS)[number];
export const PLAYERS_PAGE = 12;

export type PlayerFriend = "none" | "pending_out" | "pending_in" | "friends";
export type PlayerGame = { id: number; name: string; image: string | null };
export type PlayerCard = {
  uid: string;
  name: string;
  username: string;
  photo: string | null;
  platforms: PlayerPlatform[];
  score: number | null;
  /** null: bilinmiyor (0 değil) */
  platinum: number | null;
  level: number | null;
  joinedMs: number | null;
  friend: PlayerFriend;
  /** En çok oynadığı oyunların görselleri (en fazla 3) */
  banner: string[];
  /** Ortak oyun sayısı; 0 ise hiç yok ya da karşılaştırılamıyor */
  common: number;
  /** Ortak oyunlar; ortak yoksa oyuncunun kendi oyunları (en fazla 3) */
  games: PlayerGame[];
  /** Oyun arkadaşı ilanı */
  post: { game: string; platform: string; mic: boolean; note: string } | null;
};
export type PlayersPage = { tab: PlayerTab; total: number; page: number; more: boolean; /** Bakanın karşılaştırılacak oyunu var mı */ comparable: boolean; /** false: ortak oyunlar henüz hazırlanıyor */ ready: boolean; players: PlayerCard[] };
export type CommonGround = { count: number; games: PlayerGame[]; /** IGDB tür kimliği */ genre: number | null; friends: number };

/** Oyuncunun oyunu: [IGDB kimliği, dakika, kaynak] */
export const FROM_PLATFORM = 1;
export const FROM_LIST = 2;
export type OwnedRow = [id: number, minutes: number, from: number];

/** Aynı oyun birden çok platformda ya da listede: tek satır, süreler içinde en uzunu */
export function mergeOwned(rows: OwnedRow[]): OwnedRow[] {
  const out = new Map<number, OwnedRow>();
  for (const [id, min, from] of rows) {
    if (!(id > 0)) continue;
    const cur = out.get(id);
    out.set(id, cur ? [id, Math.max(cur[1], min), cur[2] | from] : [id, min, from]);
  }
  return [...out.values()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}

/** Başkasının görebileceği oyunlar: listelerini gizleyenin hiçbiri, platformunu gizleyenin yalnızca listedekileri */
export function visibleOwned(rows: OwnedRow[], privacy: { showLists: boolean; showPlatforms: boolean }): OwnedRow[] {
  if (!privacy.showLists) return [];
  return privacy.showPlatforms ? rows : rows.filter((r) => r[2] & FROM_LIST).map((r): OwnedRow => [r[0], 0, r[2]]);
}

/** Ortak oyunlar: ikisinin de çok oynadığı önce */
export function commonOwned(mine: OwnedRow[], theirs: OwnedRow[]): { id: number; minutes: number }[] {
  const a = new Map(mine.map((r) => [r[0], r[1]]));
  return theirs
    .filter((r) => a.has(r[0]))
    .map((r) => ({ id: r[0], minutes: Math.min(r[1], a.get(r[0])!) }))
    .sort((x, y) => y.minutes - x.minutes || x.id - y.id);
}

/** Öneri sırası: az kişide olan ortak oyun, herkeste olandan (ör. CS2) daha çok şey söyler; ikisinin de çok oynadığı da */
export function matchWeight(common: { id: number; minutes: number }[], owners: Record<number, number>): number {
  return common.reduce((s, g) => s + (1 + Math.min(1, Math.log10(1 + g.minutes / 60) / 2)) / Math.log2(1 + Math.max(2, owners[g.id] || 2)), 0);
}
