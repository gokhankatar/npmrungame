/**
 * Kayıt kodu ve oyun hediyesi kampanyası: ortak kurallar (sunucu da kullanır, burada tt yok).
 *
 * - Her üyenin 6 haneli bir kayıt kodu var; yeni üye kayıtta (ya da ?ref= bağlantısıyla) kodu girer.
 * - Kodla katılanlar yarışır: bitişte rozet puanı (XP) en yüksek olan, üç oyundan birini seçip hediye alır.
 * - Zaten üye olanlar REF_MEMBER_CODE ile (panelde kodu yazarak) katılır.
 * - Her katılım önce "beklemede": site sahibi hesabı inceleyip onaylar ya da reddeder (sahte hesap / bot koruması).
 *   Bekleyen sıralamada görünmez, katılımcı sayısına girmez; onaylanınca puanı başvurduğu andan sayılır.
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
    igdb: 92550,
    name: "Fable",
    release: "2027-02-23",
    cover: "https://images.igdb.com/igdb/image/upload/t_cover_big_2x/cobc6d.jpg",
    art: "https://media.rawg.io/media/games/e06/e06a04ece5555c8c15a7c68e22649f0c.jpg",
  },
];

/** `steam: false`: Steam bağlantısı kaldırılmış; sıralamada kalır ama kazanamaz (hediye Steam'den gider) */
export type GiftRow = { uid: string; name: string; photo: string | null; xp: number; level: number; joinedAt: number; steam?: boolean };
/** Herkese açık sıralama satırı (üye kimliği yok; yalnızca site sahibine `uid` gelir) */
export type PublicGiftRow = { rank: number; name: string; photo: string | null; xp: number; level: number; uid?: string; steam?: boolean };
/** Site sahibinin elediği ya da reddettiği katılımcı */
export type RemovedEntrant = { uid: string; name: string; photo: string | null; at: number; reason?: "removed" | "rejected"; rejectReason?: GiftRejectReasonId };

/**
 * Hazır ret gerekçeleri. Site sahibi reddederken birini seçer; metin üyeye e-postayla gider
 * ve panelde gösterilir. Sunucu da kullanır (burada `tt` yok, iki dil elle yazılı).
 */
export const GIFT_REJECT_REASONS = [
  {
    id: "disposable_email",
    label: { tr: "Geçici e-posta", en: "Disposable email" },
    text: {
      tr: "Kayıtta kullanılan e-posta adresi geçici ya da tek kullanımlık bir servise ait görünüyor. Kampanyanın adil yürüyebilmesi için yalnızca kalıcı bir e-posta adresiyle açılmış hesapların katılımını kabul ediyoruz.",
      en: "The email address used to sign up appears to belong to a temporary or disposable service. To keep the campaign fair, we only accept accounts registered with a permanent email address.",
    },
  },
  {
    id: "duplicate",
    label: { tr: "Birden fazla hesap", en: "Multiple accounts" },
    text: {
      tr: "İncelememizde aynı kişiye ait birden fazla hesapla katılım isteği gönderildiğini tespit ettik. Kampanya kuralları gereği her katılımcı yalnızca tek bir hesapla yarışabilir.",
      en: "Our review found that join requests were sent from more than one account belonging to the same person. Under the campaign rules, each participant may compete with a single account only.",
    },
  },
  {
    id: "automated",
    label: { tr: "Otomatik kayıt şüphesi", en: "Suspected automation" },
    text: {
      tr: "Hesabın açılışında ve katılım isteğinde otomatik (bot) kayıtlara benzeyen bir örüntü gözlemledik. Kampanyayı tüm katılımcılar için güvenli tutmak adına bu nitelikteki istekleri onaylayamıyoruz.",
      en: "We observed a pattern in the account's sign-up and join request that resembles automated (bot) registrations. To keep the campaign safe for everyone, we can't approve requests of this kind.",
    },
  },
  {
    id: "no_steam",
    label: { tr: "Steam bağlı değil", en: "Steam not linked" },
    text: {
      tr: "Kampanya kuralları gereği katılım için kendi Steam hesabının bağlı olması gerekiyor; kazanan oyunu Steam üzerinden hediye ediyoruz. Sana gönderdiğimiz hatırlatmaya rağmen hesabında bağlı bir Steam hesabı göremediğimiz için isteğini bu kampanyada onaylayamıyoruz.",
      en: "Under the campaign rules, your own Steam account must be linked to take part; the prize is gifted through Steam. Despite our reminder, we couldn't find a linked Steam account on your profile, so we can't approve your request for this campaign.",
    },
  },
  {
    id: "no_activity",
    label: { tr: "Hesapta etkinlik yok", en: "No account activity" },
    text: {
      tr: "Hesabında henüz bağlı bir oyun platformu, oyun takibi ya da site etkinliği bulunmuyor. Bu kampanya, sitemizi gerçekten kullanan oyuncularımız için düzenleniyor; bu nedenle isteğini şu aşamada onaylayamıyoruz.",
      en: "Your account doesn't have a linked gaming platform, tracked games or site activity yet. This campaign is for players who actively use the site, so we can't approve your request at this stage.",
    },
  },
  {
    id: "unverified",
    label: { tr: "Hesap doğrulanamadı", en: "Couldn't verify account" },
    text: {
      tr: "Hesabına ait bilgileri, kampanya için gerekli gördüğümüz ölçüde doğrulayamadık. Bu durum hesabının güvenilir olmadığı anlamına gelmez; yalnızca kampanya koşullarını bu aşamada karşılamadığını gösterir.",
      en: "We couldn't verify your account details to the extent the campaign requires. This doesn't mean your account isn't trustworthy; it simply doesn't meet the campaign requirements at this stage.",
    },
  },
  {
    id: "terms",
    label: { tr: "Koşullara uymuyor", en: "Doesn't meet the terms" },
    text: {
      tr: "Katılım isteğin, kampanya koşullarından bir ya da birkaçını karşılamıyor. Koşulların ayrıntısına kampanya sayfasından ulaşabilirsin.",
      en: "Your join request doesn't meet one or more of the campaign terms. You can find the full terms on the campaign page.",
    },
  },
] as const;
export type GiftRejectReasonId = (typeof GIFT_REJECT_REASONS)[number]["id"];
export const giftRejectReason = (id: unknown) => GIFT_REJECT_REASONS.find((r) => r.id === id) ?? GIFT_REJECT_REASONS[GIFT_REJECT_REASONS.length - 1]!;
export const isGiftRejectReason = (id: unknown): id is GiftRejectReasonId => GIFT_REJECT_REASONS.some((r) => r.id === id);
/** Onay bekleyen katılım isteği: site sahibinin incelemesi için hesap bilgileri */
export type PendingEntrant = {
  uid: string;
  name: string;
  username: string;
  photo: string | null;
  email: string;
  /** Tek kullanımlık / şüpheli e-posta alan adı */
  disposable: boolean;
  /** Hesabın açılış anı (ms) */
  createdAt: number;
  /** İsteğin geldiği an (ms) */
  at: number;
  code: string;
  /** Otomatik ön incelemede takılan kontroller: no_platform, no_steam, disposable, burst, same_platform, check_failed */
  flags: string[];
  platforms: string[];
  badges: number;
  xp: number;
  level: number;
  /** İstekten ±10 dk içinde gelen başka istek sayısı (bot dalgası işareti) */
  burst: number;
  /** "Platform bağla" uyarısının gönderildiği an (0: uyarılmadı) */
  warnedAt: number;
};

/** Tek kullanımlık e-posta servisleri (alan adı ya da içinde geçen parça) */
const DISPOSABLE = ["mailinator", "guerrillamail", "10minutemail", "tempmail", "temp-mail", "tmpmail", "yopmail", "trashmail", "throwaway", "getnada", "dispostable", "sharklasers", "maildrop", "mohmal", "emailondeck", "fakeinbox", "minuteinbox", "spamgourmet", "mailnesia", "mintemail", "tempail", "burnermail", "moakt", "emailfake", "fakemail", "diycharm", "1secmail", "mail.tm", "mail.gw", "inboxkitten", "tempinbox", "crazymailing", "mytemp"];
export const isDisposableEmail = (email: string) => {
  const d = email.split("@")[1]?.toLowerCase() || "";
  return !!d && DISPOSABLE.some((x) => d.includes(x));
};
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
  /** Yalnızca site sahibine: elenenler / reddedilenler */
  removed?: RemovedEntrant[];
  /** Yalnızca site sahibine: onay bekleyenler */
  pending?: PendingEntrant[];
  pendingCount?: number;
  pendingPage?: number;
  pendingPages?: number;
};
export const GIFT_PAGE_SIZE = 20;

export type GiftBoard = {
  endsAt: number;
  min: number;
  count: number;
  rows: GiftRow[];
  /** Kendi kodun ve kaç kişinin katıldığı; ilk 50'de değilsen kendi satırın `row`da */
  me: { code: string; invited: number; joined: boolean; pending: boolean; warned?: boolean; steam?: boolean; rejected: boolean; rejectReason?: GiftRejectReasonId; rank: number | null; row: GiftRow | null };
  /** Süre bitti: sıralama bitiş anında donduruldu */
  ended: boolean;
  /** Bittiyse ve en az `min` katılımcı varsa birinci */
  winner: GiftRow | null;
};
