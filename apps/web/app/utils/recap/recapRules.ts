/** Yıl özeti: koşullar, açık olduğu tarih aralığı ve veri biçimi (sunucu + tarayıcı ortak) */
/** İçinde bulunulan yıl (Türkiye saati) */
export const recapYear = (now = Date.now()) => new Date(now + 3 * 3600_000).getUTCFullYear();
export const RECAP_MIN_LEVEL = 7;
export const RECAP_MIN_GAMES = 10;

/** 15 – 31 Aralık (Türkiye saati). Yeni yıl girince kapanır, her Aralık kendiliğinden açılır */
export function recapOpen(now = Date.now()) {
  return now >= Date.UTC(recapYear(now), 11, 14, 21);
}

export type RecapGame = {
  name: string;
  /** 0 = Ocak */
  month: number;
  /** Dikey kapak (IGDB) */
  cover: string | null;
  /** Yatay görsel (listedeki) */
  wide: string | null;
  /** Platformlardaki oynama süresi (dk), bilinmiyorsa 0 */
  minutes: number;
  /** Bütün başarımlar / platin */
  full: boolean;
  /** Başarım yüzdesi (0–100); platform bildirmiyorsa null */
  pct: number | null;
};

export type RecapData = {
  year: number;
  eligible: boolean;
  need: { level: number; games: number };
  have: { level: number; games: number };
  player: { name: string; photo: string | null };
  games: RecapGame[];
  totals: { games: number; hours: number; full: number; topMonth: number; topGame: string | null } | null;
};
