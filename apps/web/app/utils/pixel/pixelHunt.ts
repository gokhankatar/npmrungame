/**
 * Piksel Avı: kapak / afiş çok pikselli açılır, her yanlış tahminde netleşir. Sunucu ve istemci ortak kuralları.
 * (Sunucu da kullanır: burada tt yok.)
 */

export type PixelKind = "game" | "film" | "series";

/** Deneme hakkı; 1. denemede bilen MAX_TRIES puan, sonuncuda 1 puan alır */
export const PIXEL_MAX_TRIES = 6;
/** Her adımda görselin genişliği (piksel). Adım = o ana kadarki yanlış tahmin sayısı */
export const PIXEL_STEPS = [6, 10, 16, 26, 42, 70] as const;
/** Düello: tur sayısı, açma koşulu (rozet seviyesi) ve aylık hak */
export const DUEL_ROUNDS = 5;
export const DUEL_MIN_LEVEL = 7;
export const DUEL_MONTHLY = 10;
/** Düello bu kadar gün açık kalır */
export const DUEL_DAYS = 7;

export const pixelScore = (wrong: number, solved: boolean) => (solved ? Math.max(1, PIXEL_MAX_TRIES - wrong) : 0);

export type PixelTry = { text: string; ok: boolean; skip?: boolean };

/** Oyuncuya dönen oturum durumu: cevap ancak oyun bitince gelir */
export type PixelState = {
  sid: string;
  kind: PixelKind;
  tries: PixelTry[];
  step: number;
  done: boolean;
  solved: boolean;
  score: number;
  answer: { name: string; year: number | null } | null;
  mode: "daily" | "duel";
  round?: number;
};

export type PixelHit = { ref: string; name: string; year: number | null; kind: PixelKind };

/** Düello alanı: görseller yalnızca bu türden gelir */
export type DuelKind = PixelKind | "mix";
export const DUEL_KINDS: DuelKind[] = ["mix", "game", "film", "series"];
/** Düelloda en fazla oyuncu (açan dahil) */
export const DUEL_MAX_PLAYERS = 6;

/**
 * Takım düzeni: 4 ya da 6 kişide 2'li takımlar (açan + ilk seçtiği, sonra sırayla ikişer); 2, 3 ve 5 kişide herkes kendine.
 */
export const duelTeams = (players: number) => players >= 4 && players % 2 === 0;

export type DuelPlayer = {
  uid: string;
  name: string;
  photo: string | null;
  /** Tur puanları: null = oynamadı, -1 = oynadı ama sen o turu oynamadan görünmez */
  scores: (number | null)[];
  /** Toplam yalnızca düello bitince ya da kendin için */
  total: number | null;
  team: number;
  /** Anlık takip (düello sürerken): açık tur ve o turdaki deneme sayısı */
  live: DuelLive | null;
};
/** Oyuncunun o anki hâli; tries null = turu bitirdi (sonuç, sen o turu oynayınca görünür) */
export type DuelLive = { round: number; tries: number | null; done: boolean; at: number };
export type DuelSummary = {
  id: string;
  kind: DuelKind;
  teams: boolean;
  players: DuelPlayer[];
  me: string;
  host: boolean;
  createdAt: number;
  expiresAt: number;
  status: "open" | "done" | "expired";
  /** Sıradaki oynanacak tur (0'dan), bitti ise null */
  nextRound: number | null;
  /** Bitince: oyuncu ya da takım sıralaması (1 = birinci); senin sıran */
  rank: number | null;
};

export type PixelMe = {
  date: string;
  daily: PixelState | null;
  level: number;
  duel: { allowed: boolean; left: number; limit: number; need: number };
  duels: DuelSummary[];
};

/** Ad karşılaştırma: büyük-küçük, aksan, noktalama ve "the" farkı önemsiz */
export function pixelNorm(s: string) {
  return String(s || "")
    .toLocaleLowerCase("en")
    .replace(/ı/g, "i")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^the /, "")
    .trim();
}

/** Türkiye saatiyle bugünün tarihi (YYYY-AA-GG); günün görseli gece yarısı değişir */
export function pixelToday(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const pixelMonth = (now = Date.now()) => pixelToday(now).slice(0, 7);
