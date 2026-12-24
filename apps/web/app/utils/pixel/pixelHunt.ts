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
/** Sıradakinin tahmin süresi; dolunca otomatik pas */
export const DUEL_TURN_MS = 30_000;
/** Tur bitince cevabın gösterildiği ara (sonraki turun saati bundan sonra işler) */
export const DUEL_REVEAL_MS = 5_000;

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
  /** Tur puanları: null = tur oynanmadı; turu bilen puanı alır, öteki herkes 0 */
  scores: (number | null)[];
  total: number;
  team: number;
};

/**
 * Sırayla düello: aynı görsel herkese; sıra tek kişide, tahmin ya da pas edince sıra karşıya geçer.
 * Her yanlış ya da pas görseli netleştirir; ilk bilen turun puanını alır (erken bilen çok alır).
 */
export type DuelMove = { uid: string; kind: "guess" | "pass" | "timeout"; text?: string; ok?: boolean; at: number };
export type DuelRoundResult = { winner: string | null; points: number; answer: { name: string; year: number | null }; kind: PixelKind; moves: DuelMove[] };
export type DuelGame = {
  /** Açık tur (0'dan); düello bitince DUEL_ROUNDS */
  round: number;
  kind: PixelKind | null;
  /** Netlik adımı = bu turdaki hamle sayısı */
  step: number;
  /** Bu turdaki hamleler (eski → yeni) */
  moves: DuelMove[];
  /** Sıradaki oyuncu; düello bitince null */
  turn: string | null;
  /** Sıranın başladığı an (tur arasında biraz ileride) ve bittiği an */
  turnAt: number | null;
  turnEndsAt: number | null;
  /** Şu an bilen kaç puan alır */
  points: number;
  rounds: DuelRoundResult[];
};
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
  /** Sıra sende mi (düello açıkken) */
  myTurn: boolean;
  /** Eski (herkes kendi turunu oynadığı) düellolarda null */
  game: DuelGame | null;
  /** Sunucunun saati: geri sayım istemcinin saatinden bağımsız olsun */
  serverNow: number;
  /** Bitince: oyuncu ya da takım sıralaması (1 = birinci); senin sıran */
  rank: number | null;
};

/** Sıra düzeni: taraflar dönüşümlü (takımda A1, B1, A2, B2…); her tur bir sonraki oyuncu başlar */
export function duelOrder(players: string[]): string[] {
  if (!duelTeams(players.length)) return [...players];
  const sides: string[][] = [];
  for (let i = 0; i < players.length; i += 2) sides.push(players.slice(i, i + 2));
  return [0, 1].flatMap((k) => sides.map((s) => s[k]!));
}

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
