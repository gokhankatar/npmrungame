/** Yıl özeti: koşullar, açık olduğu tarih aralığı ve veri biçimi (sunucu + tarayıcı ortak) */
export const RECAP_YEAR = 2026;
export const RECAP_MIN_LEVEL = 7;
export const RECAP_MIN_GAMES = 10;

/** 15 Aralık – 31 Ocak (Türkiye saati) */
export function recapOpen(now = Date.now()) {
  const from = Date.UTC(RECAP_YEAR, 11, 14, 21);
  const to = Date.UTC(RECAP_YEAR + 1, 0, 31, 21);
  return now >= from && now < to;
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
