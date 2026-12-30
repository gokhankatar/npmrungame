/**
 * Rozet sistemi — tanımlar + hesap (sunucu cron'u ve arayüz aynı dosyayı kullanır).
 *
 * Saklama (registered_users, yalnızca sunucu yazar — docs.rules serverOnlyUserKeys):
 *   badges: { [badgeId]: { t: kademe 0..4, v: güncel değer, at?: ilk kazanma ms, tAt?: son kademe ms } }
 *   badgeXp, badgeLevel, badgesUpdatedAtMs
 *
 * Kademe hiç düşmez (en yüksek ulaşılan kalır); `v` her hesapta güncellenir (ilerleme çubuğu).
 */

/** Kişiye özel rozetlerin sahibi: Zeynep Katar */
const ZEYNEP_UID = "krPRlBgDvteF8HHm0tZSRFDSyWE2";

export type BadgeCategory = "start" | "marathon" | "hunter" | "collector" | "quiz" | "social" | "special";

export type BadgeMetrics = {
  /** Bağlı platform sayısı (Steam, PSN, Xbox, Epic, Nintendo) */
  connected: number;
  hours: number;
  games: number;
  achievements: number;
  platinum: number;
  completed: number;
  /** Kütüphane değeri (TL) */
  libraryTry: number;
  friends: number;
  /** Top 9 listesindeki oyun sayısı */
  top10: number;
  /** 1: kurucu üye (2026'da katıldı) */
  founder: number;
  /** Sıralama kademesi: 1 ilk 25, 2 ilk 10, 3 ilk 3, 4 birinci */
  rankTier: number;
  /** Quizlerden toplanan puan */
  quizPoints: number;
  /** Bitirilen quiz sayısı */
  quizPlayed: number;
  /** Hatasız bitirilen quiz sayısı */
  quizPerfect: number;
  /** Tek bir oyunda en uzun oynama (saat) */
  topGameHours: number;
  /** 100 saati geçen oyun sayısı */
  longGames: number;
  /** Altın kupa / çok nadir başarım */
  goldCount: number;
  epicGames: number;
  nintendoGames: number;
  /** Bitirdiği film, dizi ve en zor seviyedeki quizler */
  filmQuiz: number;
  seriesQuiz: number;
  hardQuiz: number;
  /** 1: en az bir oyun, bir film ve bir dizi quizi bitirdi */
  quizTrio: number;
  /** Bu rozet dışındaki kazanılmış rozetler (computeBadges doldurur) */
  badgeCount: number;
  /** "Bu yıl bitirdiklerim" listesi */
  yearDone: number;
  /** Üyelik süresi (gün) */
  memberDays: number;
  /** "Ne oynasam"da incelettiği oyun */
  fitRuns: number;
  psnLevel: number;
  gamerscore: number;
  /** 1: uygulamaya yıldız verdi */
  rated: number;
  /** Yazdığı öneri + destek talebi */
  feedback: number;
  /** 1: YouTube kanalı bağlı */
  youtube: number;
  /** 1: kişiye özel rozetlerin sahibi (bkz. onlyFor) */
  exclusive: number;
  /** 1: masaüstü uygulamasıyla giriş yaptı */
  desktop: number;
  /** Piksel Avı'nda bilinen görsel sayısı (günün görseli + düello turları) */
  pixelSolved: number;
  /** Kazanılan Piksel Avı düellosu (takımda kazanınca ikisi de sayar) */
  duelWins: number;
  /** Kayıt koduyla katılan arkadaş sayısı */
  invited: number;
};

export type BadgeDef = {
  id: string;
  category: BadgeCategory;
  icon: string;
  name: string;
  nameEn: string;
  /** {n}: sıradaki eşik */
  desc: string;
  descEn: string;
  metric: keyof BadgeMetrics;
  /** Kademe eşikleri (artan). Tek eşik = tek seferlik rozet */
  tiers: number[];
  unit?: string;
  unitEn?: string;
  /** Eşik yerine gösterilecek kademe adları (ör. sıralama) */
  tierLabels?: string[];
  tierLabelsEn?: string[];
  /** Özel (holografik) rozet */
  special?: boolean;
  /** Yalnızca bu oyunculara özel: başkası kazanamaz, rozet listesinde de görmez */
  onlyFor?: string[];
  /** Kademe başına XP (1. kademeden başlar); verilmezse TIER_XP / tek seferlik 40. Ekosistemi büyüten işler daha çok kazandırır */
  tierXp?: number[];
};

export type BadgeEntry = { t: number; v: number; at?: number; tAt?: number };
export type BadgeMap = Record<string, BadgeEntry>;

export const BADGE_CATEGORIES: { id: BadgeCategory; name: string; nameEn: string; icon: string }[] = [
  { id: "start", name: "Başlangıç", nameEn: "Getting started", icon: "mdi-flag-checkered" },
  { id: "marathon", name: "Maraton", nameEn: "Marathon", icon: "mdi-timer-sand" },
  { id: "hunter", name: "Avcı", nameEn: "Hunter", icon: "mdi-trophy-outline" },
  { id: "collector", name: "Koleksiyon", nameEn: "Collection", icon: "mdi-bookshelf" },
  { id: "quiz", name: "Quiz", nameEn: "Quiz", icon: "mdi-head-question-outline" },
  { id: "social", name: "Sosyal", nameEn: "Social", icon: "mdi-account-group-outline" },
  { id: "special", name: "Özel", nameEn: "Special", icon: "mdi-star-four-points-outline" },
];

export const BADGES: BadgeDef[] = [
  {
    id: "first_step",
    category: "start",
    icon: "mdi-link-variant",
    name: "İlk Adım",
    nameEn: "First Step",
    desc: "İlk platform hesabını bağla",
    descEn: "Connect your first platform account",
    metric: "connected",
    tiers: [1],
    tierXp: [100],
  },
  {
    id: "platform_hopper",
    category: "start",
    icon: "mdi-gamepad-variant-outline",
    name: "Platform Gezgini",
    nameEn: "Platform Hopper",
    desc: "{n} platform hesabı bağla",
    descEn: "Connect {n} platform accounts",
    metric: "connected",
    tiers: [2, 3, 4, 5],
    tierXp: [60, 80, 100, 150],
    unit: "platform",
    unitEn: "platforms",
  },
  {
    id: "desktop_app",
    category: "start",
    icon: "mdi-desktop-tower-monitor",
    name: "Masaüstü Oyuncusu",
    nameEn: "Desktop Player",
    desc: "Masaüstü uygulamasını indir ve giriş yap",
    descEn: "Install the desktop app and sign in",
    metric: "desktop",
    tiers: [1],
    tierXp: [150],
  },
  {
    id: "curator",
    category: "start",
    icon: "mdi-format-list-numbered",
    name: "Küratör",
    nameEn: "Curator",
    desc: "Top 9 listeni tamamla",
    descEn: "Complete your Top 9 list",
    metric: "top10",
    tiers: [9],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "veteran",
    category: "start",
    icon: "mdi-calendar-star",
    name: "Kıdemli Üye",
    nameEn: "Veteran Member",
    desc: "{n} gündür npmrungame üyesi ol",
    descEn: "Be a npmrungame member for {n} days",
    metric: "memberDays",
    tiers: [30, 180, 365, 1095],
    unit: "gün",
    unitEn: "days",
  },
  {
    id: "oracle",
    category: "start",
    icon: "mdi-crystal-ball",
    name: "Kâhin",
    nameEn: "Oracle",
    desc: "Ne oynasam'da {n} oyun incelet",
    descEn: "Analyse {n} games in What to play",
    metric: "fitRuns",
    tiers: [1, 5, 15, 40],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "marathoner",
    category: "marathon",
    icon: "mdi-timer-outline",
    name: "Maratoncu",
    nameEn: "Marathoner",
    desc: "Toplam {n} saat oyna",
    descEn: "Play {n} hours in total",
    metric: "hours",
    tiers: [100, 500, 1500, 5000],
    unit: "saat",
    unitEn: "hours",
  },
  {
    id: "finisher",
    category: "marathon",
    icon: "mdi-flag-checkered",
    name: "Bitirici",
    nameEn: "Finisher",
    desc: "Bitirdiklerim listene {n} oyun ekle",
    descEn: "Add {n} games to your completed list",
    metric: "completed",
    tiers: [5, 25, 75, 200],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "loyal",
    category: "marathon",
    icon: "mdi-sword-cross",
    name: "Sadık Oyuncu",
    nameEn: "One True Game",
    desc: "Tek bir oyunda {n} saat geçir",
    descEn: "Spend {n} hours in a single game",
    metric: "topGameHours",
    tiers: [50, 200, 750, 2000],
    unit: "saat",
    unitEn: "hours",
  },
  {
    id: "long_haul",
    category: "marathon",
    icon: "mdi-clock-check-outline",
    name: "Yüz Saat Kulübü",
    nameEn: "Hundred Hour Club",
    desc: "{n} oyunda 100 saati geç",
    descEn: "Pass 100 hours in {n} games",
    metric: "longGames",
    tiers: [1, 5, 15, 30],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "year_star",
    category: "marathon",
    icon: "mdi-calendar-check-outline",
    name: "Yılın Oyuncusu",
    nameEn: "Player of the Year",
    desc: "Bir yıl içinde {n} oyun bitir",
    descEn: "Finish {n} games in one year",
    metric: "yearDone",
    tiers: [3, 10, 25, 50],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "achiever",
    category: "hunter",
    icon: "mdi-medal-outline",
    name: "Başarım Avcısı",
    nameEn: "Achievement Hunter",
    desc: "{n} başarım / kupa aç",
    descEn: "Unlock {n} achievements / trophies",
    metric: "achievements",
    tiers: [250, 1500, 5000, 15000],
    unit: "başarım",
    unitEn: "achievements",
  },
  {
    id: "platinum_hunter",
    category: "hunter",
    icon: "mdi-trophy-variant",
    name: "Platin Avcısı",
    nameEn: "Platinum Hunter",
    desc: "{n} platin kupa ya da %100 oyun",
    descEn: "{n} platinum trophies or 100% games",
    metric: "platinum",
    tiers: [1, 10, 50, 150],
    unit: "platin",
    unitEn: "platinum",
  },
  {
    id: "gold_hunter",
    category: "hunter",
    icon: "mdi-medal",
    name: "Altın Avcısı",
    nameEn: "Gold Hunter",
    desc: "{n} altın kupa ya da çok nadir başarım kazan",
    descEn: "Earn {n} gold trophies or very rare achievements",
    metric: "goldCount",
    tiers: [10, 50, 150, 500],
    unit: "altın",
    unitEn: "gold",
  },
  {
    id: "psn_level",
    category: "hunter",
    icon: "mdi-sony-playstation",
    name: "PlayStation Ustası",
    nameEn: "PlayStation Master",
    desc: "PlayStation kupa seviyeni {n} yap",
    descEn: "Reach PlayStation trophy level {n}",
    metric: "psnLevel",
    tiers: [50, 200, 350, 600],
    unit: "seviye",
    unitEn: "level",
  },
  {
    id: "gamerscore",
    category: "hunter",
    icon: "mdi-microsoft-xbox",
    name: "Xbox Ustası",
    nameEn: "Xbox Master",
    desc: "{n} Gamerscore'a ulaş",
    descEn: "Reach {n} Gamerscore",
    metric: "gamerscore",
    tiers: [1000, 10000, 50000, 150000],
    unit: "puan",
    unitEn: "points",
  },
  {
    id: "top_player",
    category: "hunter",
    icon: "mdi-podium",
    name: "Zirve",
    nameEn: "Summit",
    desc: "En İyi Oyuncular sıralamasında {n}",
    descEn: "Reach {n} in the Top Players ranking",
    metric: "rankTier",
    tiers: [1, 2, 3, 4],
    tierLabels: ["ilk 25", "ilk 10", "ilk 3", "1. sıra"],
    tierLabelsEn: ["top 25", "top 10", "top 3", "#1"],
  },
  {
    id: "collector",
    category: "collector",
    icon: "mdi-bookshelf",
    name: "Koleksiyoncu",
    nameEn: "Collector",
    desc: "Kütüphanende {n} oyun oyna",
    descEn: "Play {n} games in your library",
    metric: "games",
    tiers: [50, 150, 400, 1000],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "treasure",
    category: "collector",
    icon: "mdi-diamond-stone",
    name: "Hazine Avcısı",
    nameEn: "Treasure Hunter",
    desc: "Kütüphane değerin ₺{n} olsun",
    descEn: "Reach a library value of ₺{n}",
    metric: "libraryTry",
    tiers: [5000, 25000, 75000, 200000],
    unit: "₺",
    unitEn: "₺",
  },
  {
    id: "epic_vault",
    category: "collector",
    icon: "mdi-controller-classic",
    name: "Epic Koleksiyoncusu",
    nameEn: "Epic Collector",
    desc: "Epic Games kütüphaneni {n} oyuna çıkar",
    descEn: "Grow your Epic Games library to {n} games",
    metric: "epicGames",
    tiers: [50, 150, 300, 600],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "switch_fan",
    category: "collector",
    icon: "mdi-nintendo-switch",
    name: "Switch Sevdalısı",
    nameEn: "Switch Lover",
    desc: "Nintendo'da {n} oyun oyna",
    descEn: "Play {n} games on Nintendo",
    metric: "nintendoGames",
    tiers: [20, 50, 100, 200],
    unit: "oyun",
    unitEn: "games",
  },
  {
    id: "quiz_played",
    category: "quiz",
    icon: "mdi-head-question-outline",
    name: "Quiz Tutkunu",
    nameEn: "Quiz Regular",
    desc: "{n} quiz tamamla",
    descEn: "Complete {n} quizzes",
    metric: "quizPlayed",
    tiers: [2, 10, 25, 50],
    unit: "quiz",
    unitEn: "quizzes",
  },
  {
    id: "quiz_master",
    category: "quiz",
    icon: "mdi-head-lightbulb-outline",
    name: "Quiz Ustası",
    nameEn: "Quiz Master",
    desc: "Quizlerden {n} puan topla",
    descEn: "Earn {n} points from quizzes",
    metric: "quizPoints",
    tiers: [100, 500, 1500, 5000],
    unit: "puan",
    unitEn: "points",
  },
  {
    id: "quiz_perfect",
    category: "quiz",
    icon: "mdi-bullseye-arrow",
    name: "Kusursuz",
    nameEn: "Flawless",
    desc: "Bir quizde tüm soruları doğru bil",
    descEn: "Answer every question in a quiz correctly",
    metric: "quizPerfect",
    tiers: [1],
  },
  {
    id: "film_buff",
    category: "quiz",
    icon: "mdi-movie-open-outline",
    name: "Film Kurdu",
    nameEn: "Film Buff",
    desc: "{n} film quizi bitir",
    descEn: "Finish {n} film quizzes",
    metric: "filmQuiz",
    tiers: [3, 15, 40, 80],
    unit: "quiz",
    unitEn: "quizzes",
  },
  {
    id: "series_buff",
    category: "quiz",
    icon: "mdi-television-classic",
    name: "Dizi Tutkunu",
    nameEn: "Series Fan",
    desc: "{n} dizi quizi bitir",
    descEn: "Finish {n} series quizzes",
    metric: "seriesQuiz",
    tiers: [3, 15, 40, 80],
    unit: "quiz",
    unitEn: "quizzes",
  },
  {
    id: "hard_mode",
    category: "quiz",
    icon: "mdi-brain",
    name: "Zoru Seven",
    nameEn: "Hard Mode",
    desc: "En zor seviyede {n} quiz bitir",
    descEn: "Finish {n} quizzes on the hardest level",
    metric: "hardQuiz",
    tiers: [3, 10, 30, 75],
    unit: "quiz",
    unitEn: "quizzes",
  },
  {
    id: "quiz_trio",
    category: "quiz",
    icon: "mdi-cards-outline",
    name: "Üçü Bir Arada",
    nameEn: "Triple Feature",
    desc: "Bir oyun, bir film ve bir dizi quizi bitir",
    descEn: "Finish a game, a film and a series quiz",
    metric: "quizTrio",
    tiers: [1],
  },
  {
    id: "pixel_hunter",
    category: "quiz",
    icon: "mdi-dots-grid",
    name: "Piksel Avcısı",
    nameEn: "Pixel Hunter",
    desc: "Piksel Avı'nda {n} görseli bil",
    descEn: "Guess {n} pictures in Pixel Hunt",
    metric: "pixelSolved",
    tiers: [5, 25, 75, 200],
    unit: "görsel",
    unitEn: "pictures",
  },
  {
    id: "pixel_duelist",
    category: "quiz",
    icon: "mdi-sword-cross",
    name: "Düellocu",
    nameEn: "Duelist",
    desc: "{n} Piksel Avı düellosu kazan",
    descEn: "Win {n} Pixel Hunt duels",
    metric: "duelWins",
    tiers: [1, 5, 20, 50],
    unit: "düello",
    unitEn: "duels",
  },
  {
    id: "social",
    category: "social",
    icon: "mdi-account-heart-outline",
    name: "Sosyal Oyuncu",
    nameEn: "Social Gamer",
    desc: "{n} arkadaş edin",
    descEn: "Make {n} friends",
    metric: "friends",
    tiers: [1, 5, 15, 30],
    tierXp: [30, 60, 120, 240],
    unit: "arkadaş",
    unitEn: "friends",
  },
  {
    id: "ambassador",
    category: "social",
    icon: "mdi-account-multiple-plus-outline",
    name: "Elçi",
    nameEn: "Ambassador",
    desc: "Kayıt kodunla {n} arkadaşın katılsın",
    descEn: "Get {n} friends to join with your invite code",
    metric: "invited",
    tiers: [1, 5, 15, 30],
    tierXp: [60, 120, 250, 500],
    unit: "kişi",
    unitEn: "people",
  },
  {
    id: "streamer",
    category: "social",
    icon: "mdi-youtube-tv",
    name: "Yayıncı",
    nameEn: "Creator",
    desc: "YouTube kanalını profiline bağla",
    descEn: "Link your YouTube channel to your profile",
    metric: "youtube",
    tiers: [1],
  },
  {
    id: "star_giver",
    category: "social",
    icon: "mdi-star-face",
    name: "Yıldız Veren",
    nameEn: "Star Giver",
    desc: "npmrungame'e yıldız ver",
    descEn: "Rate npmrungame",
    metric: "rated",
    tiers: [1],
  },
  {
    id: "voice",
    category: "social",
    icon: "mdi-bullhorn-outline",
    name: "Söz Sahibi",
    nameEn: "Voice Heard",
    desc: "Bir öneri ya da destek mesajı gönder",
    descEn: "Send a suggestion or a support message",
    metric: "feedback",
    tiers: [1],
  },
  {
    id: "badge_hunter",
    category: "social",
    icon: "mdi-hexagon-multiple",
    name: "Rozet Avcısı",
    nameEn: "Badge Hunter",
    desc: "{n} farklı rozet kazan",
    descEn: "Earn {n} different badges",
    metric: "badgeCount",
    tiers: [5, 15, 25, 30],
    unit: "rozet",
    unitEn: "badges",
  },
  {
    id: "founder",
    category: "special",
    icon: "mdi-rocket-launch-outline",
    name: "Kurucu Üye",
    nameEn: "Founding Member",
    desc: "npmrungame'e ilk yılında katıldın",
    descEn: "Joined npmrungame in its first year",
    metric: "founder",
    tiers: [1],
    special: true,
  },
  // ---- Kişiye özel (yalnızca Zeynep Katar) ----
  {
    id: "zk_queen",
    category: "special",
    icon: "mdi-crown",
    name: "Oyun Kraliçesi",
    nameEn: "Queen of Games",
    desc: "Bu sitenin tek ve gerçek kraliçesi",
    descEn: "The one and only queen of this site",
    metric: "exclusive",
    tiers: [1],
    special: true,
    onlyFor: [ZEYNEP_UID],
  },
  {
    id: "zk_coop",
    category: "special",
    icon: "mdi-account-heart",
    name: "Co-op Partnerim",
    nameEn: "My Co-op Partner",
    desc: "Hayatın co-op modundaki en iyi takım arkadaşı",
    descEn: "The best teammate in life's co-op mode",
    metric: "exclusive",
    tiers: [1],
    special: true,
    onlyFor: [ZEYNEP_UID],
  },
  {
    id: "zk_heart",
    category: "special",
    icon: "mdi-heart",
    name: "Kalbimin Sahibi",
    nameEn: "Owner of My Heart",
    desc: "Bu siteyi yapanın kalbini kazanan tek oyuncu",
    descEn: "The only player who won the heart of this site's maker",
    metric: "exclusive",
    tiers: [1],
    special: true,
    onlyFor: [ZEYNEP_UID],
  },
];

export const BADGE_BY_ID: Record<string, BadgeDef> = Object.fromEntries(BADGES.map((b) => [b.id, b]));

/** Bu oyuncunun görebileceği ve kazanabileceği rozetler (kişiye özel olanlar yalnızca sahibine) */
export const badgesFor = (uid: string | null | undefined) =>
  BADGES.filter((d) => !d.onlyFor || (!!uid && d.onlyFor.includes(uid)));
/** Kişiye özel rozeti olan oyuncu mu (metrik) */
export const exclusiveMetric = (uid: string) => (BADGES.some((d) => d.onlyFor?.includes(uid)) ? 1 : 0);

export const TIER_NAMES = ["", "Bronz", "Gümüş", "Altın", "Platin"];
export const TIER_NAMES_EN = ["", "Bronze", "Silver", "Gold", "Platinum"];

/** Kademe başına XP (kümülatif toplanır); tek seferlik 40, özel 100 */
const TIER_XP = [0, 10, 25, 60, 150];
const SINGLE_XP = 40;
const SPECIAL_XP = 100;

export const isSingle = (d: BadgeDef) => d.tiers.length === 1;

/** Kart malzemesi: kademeli → bronze…platinum, tek seferlik → emerald, özel → holo */
export type BadgeMaterial = "locked" | "bronze" | "silver" | "gold" | "platinum" | "emerald" | "holo";

export function badgeMaterial(d: BadgeDef, t: number): BadgeMaterial {
  if (t <= 0) return "locked";
  if (d.special) return "holo";
  if (isSingle(d)) return "emerald";
  return (["bronze", "silver", "gold", "platinum"] as const)[Math.min(4, t) - 1]!;
}

export function tierFor(d: BadgeDef, v: number) {
  let t = 0;
  for (let i = 0; i < d.tiers.length; i++) if (v >= d.tiers[i]!) t = i + 1;
  return t;
}

export function badgeXpFor(d: BadgeDef, t: number) {
  if (t <= 0) return 0;
  if (d.tierXp) return d.tierXp.slice(0, t).reduce((a, x) => a + x, 0);
  if (d.special) return SPECIAL_XP;
  if (isSingle(d)) return SINGLE_XP;
  let xp = 0;
  for (let i = 1; i <= t; i++) xp += TIER_XP[i] || 0;
  return xp;
}

/** Seviye L için gereken toplam XP: 25·L·(L−1) → 0, 50, 150, 300, 500, 750… */
/** Türkçe altyazıyı kullanmak için gereken en düşük rozet seviyesi (sunucu da bunu denetleyecek) */
export const SUBTITLE_MIN_LEVEL = 10;
/** Seviyesi yetmeyen üye bu kadar jetonu varsa da açabilir; jeton harcanmaz */
export const SUBTITLE_MIN_TOKENS = 50;
/** Oyun rehberlerini okumak için gereken en düşük rozet seviyesi (sunucu denetler) */
export const GUIDE_MIN_LEVEL = 5;
export const xpForLevel = (l: number) => 25 * l * (l - 1);

export function levelFromXp(xp: number) {
  let level = 1;
  while (xp >= xpForLevel(level + 1)) level++;
  const cur = xpForLevel(level);
  const next = xpForLevel(level + 1);
  return { level, cur, next, pct: Math.max(0, Math.min(100, ((xp - cur) / (next - cur)) * 100)) };
}

export type BadgeComputeResult = {
  badges: BadgeMap;
  xp: number;
  level: number;
  /** Bu hesapta yeni ulaşılan kademeler */
  gained: { id: string; t: number }[];
};

export function computeBadges(prev: BadgeMap | null | undefined, m: BadgeMetrics, now = Date.now()): BadgeComputeResult {
  const badges: BadgeMap = {};
  const gained: { id: string; t: number }[] = [];
  let xp = 0;
  // Rozet Avcısı diğer rozetleri sayar; kendisi ve kişiye özel olanlar sayılmaz
  const others = BADGES.filter(
    (d) => d.metric !== "badgeCount" && !d.onlyFor && Math.max(Number(prev?.[d.id]?.t) || 0, tierFor(d, Number(m[d.metric]) || 0)) > 0
  ).length;
  for (const d of BADGES) {
    // Kişiye özel rozet: sahibi değilse hiç hesaplanmaz (metrik yalnızca sahibinde 1)
    if (d.onlyFor && !m.exclusive && !prev?.[d.id]) continue;
    const own = d.metric === "badgeCount" ? others : Number(m[d.metric]) || 0;
    const v = Math.max(0, Math.round(own));
    const old = prev?.[d.id];
    const oldT = Math.max(0, Number(old?.t) || 0);
    const t = Math.max(oldT, tierFor(d, v));
    if (t > oldT) gained.push({ id: d.id, t });
    if (t > 0 || v > 0) {
      const e: BadgeEntry = { t, v };
      if (t > 0) {
        e.at = Number(old?.at) || now;
        e.tAt = t > oldT ? now : Number(old?.tAt) || now;
      }
      badges[d.id] = e;
    }
    xp += badgeXpFor(d, t);
  }
  return { badges, xp, level: levelFromXp(xp).level, gained };
}

/** Vitrin: en yüksek kademe, sonra özel/XP, sonra en yeni */
export function topBadges(map: BadgeMap | null | undefined, n = 3): { id: string; t: number }[] {
  if (!map) return [];
  return Object.entries(map)
    .filter(([id, e]) => BADGE_BY_ID[id] && Number(e?.t) > 0)
    .map(([id, e]) => ({ id, t: Number(e.t), w: badgeXpFor(BADGE_BY_ID[id]!, Number(e.t)), at: Number(e.tAt || 0) }))
    .sort((a, b) => b.w - a.w || b.at - a.at)
    .slice(0, n)
    .map(({ id, t }) => ({ id, t }));
}

export function parseBadgeMap(raw: unknown): BadgeMap {
  const out: BadgeMap = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, e] of Object.entries(raw as Record<string, any>)) {
    if (!BADGE_BY_ID[id] || !e || typeof e !== "object") continue;
    out[id] = {
      t: Math.max(0, Math.min(4, Number(e.t) || 0)),
      v: Math.max(0, Number(e.v) || 0),
      at: Number(e.at) || undefined,
      tAt: Number(e.tAt) || undefined,
    };
  }
  return out;
}

/** Eşiğin okunur hali (ör. 1500 saat, ilk 10) */
export function thresholdLabel(d: BadgeDef, tierIdx: number, en = false) {
  const labels = en ? d.tierLabelsEn : d.tierLabels;
  if (labels?.[tierIdx]) return labels[tierIdx]!;
  const n = d.tiers[tierIdx] ?? 0;
  return new Intl.NumberFormat(en ? "en-US" : "tr-TR").format(n);
}

export function badgeDesc(d: BadgeDef, tierIdx: number, en = false) {
  return (en ? d.descEn : d.desc).replace("{n}", thresholdLabel(d, tierIdx, en));
}

/** Sunucunun Redis'e yazdığı tablo (/api/badges/board) */
export type BadgeHolder = { uid: string; name: string; photo: string | null; t: number; tAt: number };
export type BadgeBoard = {
  atMs: number;
  /** Rozet hesabına giren oyuncu sayısı (nadirlik paydası) */
  total: number;
  badges: Record<string, { counts: number[]; holders: BadgeHolder[] }>;
};

/** k. kademeye (1..4) sahip oyuncu yüzdesi */
export function rarityPct(board: BadgeBoard | null | undefined, id: string, t: number) {
  if (!board?.total || t <= 0) return null;
  const c = board.badges?.[id]?.counts?.[t - 1] ?? 0;
  return (c / board.total) * 100;
}
