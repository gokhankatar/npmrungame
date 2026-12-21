/** Oyuncu profilindeki platform özeti — sunucu ve arayüzün ortak tipleri */
import type { FriendPlatform } from "~/utils/social/friendStatus";

export type PlayerPlatformGame = {
  name: string;
  image: string | null;
  minutes: number;
  got: number;
  /** Toplam başarım; platform bildirmiyorsa null */
  total: number | null;
  /** Tamamlanma yüzdesi (platform veriyorsa; Xbox) */
  pct?: number | null;
  /** Başarımı olmayan platformda (Nintendo): oynanan süre / ana hikâye süresi, en fazla 100 */
  story?: { pct: number; mainH: number } | null;
  /** Tüm başarımlar ya da platin */
  full: boolean;
  /** Steam uygulama numarası */
  appId?: number;
  /** Eşleşen IGDB oyunu (yalnızca 30 dk+ oynananlarda bakılır) */
  igdbId?: number;
  /** Son oynama / son başarım (ms) */
  lastPlayedAt?: number;
  lastAchAt?: number;
};

/** Profil bannerındaki en çok oynanan oyun */
export type PlayerShowcaseGame = { name: string; minutes: number; platform: FriendPlatform; art: string };

export type PlayerPlatform = {
  platform: FriendPlatform;
  games: number;
  minutes: number;
  /** Alınan başarım / kupa; platformda başarım yoksa null */
  got: number | null;
  /** Tamamı alınan oyun */
  full: number;
  /** En çok oynadıkları */
  top: PlayerPlatformGame[];
  /** Tüm oyunları; yalnızca kendisine ve arkadaşlarına açıktır */
  list: PlayerPlatformGame[] | null;
};

/** Yalnızca arkadaşlara görünen, profilde herkese açık kimliği olmayan platformlar */
export const PRIVATE_PLATFORMS: FriendPlatform[] = ["epic", "nintendo"];
