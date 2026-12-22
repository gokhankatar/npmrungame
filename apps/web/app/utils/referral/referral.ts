/**
 * Kayıt kodu ve oyun hediyesi kampanyası: ortak kurallar (sunucu da kullanır, burada tt yok).
 *
 * - Her üyenin 6 haneli bir kayıt kodu var; yeni üye kayıtta (ya da ?ref= bağlantısıyla) kodu girer.
 * - Kodla katılanlar yarışır: bitişte rozet puanı (XP) en yüksek olan, üç oyundan birini seçip hediye alır.
 * - Zaten üye olanlar REF_MEMBER_CODE ile (panelde tek tuşla) katılır.
 * - Sıralama katıldıktan sonra kazanılan rozet puanına göre: katılırken XP'nin anlık değeri saklanır (`xp0`), herkes sıfırdan başlar.
 * - Kampanya ancak en az REF_MIN_PLAYERS kişi kodla katılırsa geçerli.
 */

/** Karıştırılan harfler yok (0/O, 1/I/L) */
export const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const REF_LEN = 6;
/** Herkese açık kampanya kodu (reklamlarda bu verilir): site sahibinin kodu sayılır */
export const REF_CAMPAIGN_CODE = "NPMRUN";
/** Zaten üye olanların kampanyaya katılma kodu: hesap yaşı sınırı yok */
export const REF_MEMBER_CODE = "BENVAR";
export const REF_STORAGE_KEY = "npmrungame.ref";
/** Hesap açıldıktan sonra kod bu süre içinde girilebilir */
export const REF_CLAIM_DAYS = 7;

export const normalizeRefCode = (raw: unknown) =>
  String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, REF_LEN);
export const isRefCode = (code: string) => code.length === REF_LEN && [...code].every((c) => REF_ALPHABET.includes(c));

/** Kampanya bitişi: 31 Ocak 2027 23:59:59 (Türkiye) */
export const GIFT_ENDS_AT = Date.parse("2027-01-31T23:59:59+03:00");
/** Kampanya herkese duyuruldu mu: kapalıyken üst menüdeki bağlantıyı yalnızca site sahibi görür */
export const GIFT_LIVE = false;
export const REF_MIN_PLAYERS = 15;

export type GiftGame = { igdb: number; name: string; release: string; cover: string; art: string };
export const GIFT_GAMES: GiftGame[] = [
  {
    igdb: 398225,
    name: "Metro 2039",
    release: "2027-02-04",
    cover: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/cobxor.jpg",
    art: "https://images.igdb.com/igdb/image/upload/t_screenshot_huge/sc12ytu.jpg",
  },
  {
    igdb: 381235,
    name: "Tomb Raider: Legacy of Atlantis",
    release: "2027-02-12",
    cover: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/cob1kg.jpg",
    art: "https://images.igdb.com/igdb/image/upload/t_screenshot_huge/sc15cdl.jpg",
  },
  {
    igdb: 0,
    name: "Fable",
    release: "2027-02-23",
    cover: "https://media.rawg.io/media/games/e06/e06a04ece5555c8c15a7c68e22649f0c.jpg",
    art: "https://media.rawg.io/media/games/e06/e06a04ece5555c8c15a7c68e22649f0c.jpg",
  },
];

export type GiftRow = { uid: string; name: string; photo: string | null; xp: number; level: number; joinedAt: number };
/** Herkese açık sıralama satırı (üye kimliği yok; yalnızca site sahibine `uid` gelir) */
export type PublicGiftRow = { rank: number; name: string; photo: string | null; xp: number; level: number; uid?: string };
/** Site sahibinin elediği katılımcı */
export type RemovedEntrant = { uid: string; name: string; photo: string | null; at: number };
/** Herkese açık sıralama sayfası */
export type PublicGiftBoard = {
  endsAt: number;
  min: number;
  count: number;
  ended: boolean;
  winner: PublicGiftRow | null;
  page: number;
  pages: number;
  per: number;
  rows: PublicGiftRow[];
  /** Yalnızca site sahibine: elenenler */
  removed?: RemovedEntrant[];
};
export const GIFT_PAGE_SIZE = 20;

export type GiftBoard = {
  endsAt: number;
  min: number;
  count: number;
  rows: GiftRow[];
  /** Kendi kodun ve kaç kişinin katıldığı; ilk 50'de değilsen kendi satırın `row`da */
  me: { code: string; invited: number; joined: boolean; rank: number | null; row: GiftRow | null };
  /** Süre bitti: sıralama bitiş anında donduruldu */
  ended: boolean;
  /** Bittiyse ve en az `min` katılımcı varsa birinci */
  winner: GiftRow | null;
};
