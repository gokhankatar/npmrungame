import { withLang } from "./ogImages";

export const SITE_URL = "https://www.npmrungame.com";
export const SITE_NAME = "npmrungame";

/** WhatsApp / Facebook için önerilen boyut; görseller ve hangi sayfada çıktıkları: ogImages.ts */
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

export type SiteSeoOptions = {
  title: string;
  description: string;
  /** Tam canonical / og:url; verilmezse path ile birleştirilir */
  path?: string;
  image?: string;
  imageAlt?: string;
  type?: "website" | "article";
  robots?: string;
  noIndex?: boolean;
};

export type RouteSeoEntry = SiteSeoOptions & { path: string };

const DEFAULT_HOME: RouteSeoEntry = {
  title: "Oyun Takip Uygulaması | npmrungame",
  description:
    "Oyun takip uygulaması: Steam, PlayStation ve Xbox oyunlarını, başarımlarını ve oynama sürelerini tek panelde takip et. Oyuncu kartı, Top 9 ve oyuncu kıyaslama. Ücretsiz — npmrungame.",
  path: "/",
};

/** Statik sayfalar — Google sitelink adayları (indexable) */
export const STATIC_ROUTE_SEO: RouteSeoEntry[] = [
  DEFAULT_HOME,
  {
    path: "/hakkimizda",
    title: "Hakkımızda – Oyun Takip Uygulaması | npmrungame",
    description:
      "npmrungame hakkında: tüm platformlardaki oyunlarını, başarımlarını ve oynama sürelerini takip eden oyun takip uygulaması. Oyuncu kartı, Top 9 ve oyuncu kıyaslama.",
  },
  {
    path: "/indir",
    title: "Windows uygulamasını indir | npmrungame",
    description:
      "npmrungame Windows uygulaması: panelin kendi penceresinde, PlayStation tek girişle bağlanır, Epic, Nintendo ve Ubisoft kendiliğinden güncellenir. Ücretsiz.",
  },
  {
    path: "/turkce-altyazi",
    title: "Oyunlara Türkçe çeviri: menüler ve altyazılar | npmrungame",
    description:
      "Türkçesi olmayan oyunların menülerini, ipuçlarını ve altyazılarını oynarken Türkçe gör. npmrungame Windows uygulamasıyla ya da yamayı indirerek. İlk oyun: Rayman Legends Retold.",
  },
  {
    path: "/iletisim",
    title: "İletişim | npmrungame",
    description:
      "npmrungame’e yaz — öneri, işbirliği veya soru için iletişim formu.",
  },
  {
    path: "/gizlilik",
    title: "Gizlilik politikası | npmrungame",
    description:
      "npmrungame hangi verileri tutar ve hesaplarına nasıl bakılır — şeffaf gizlilik özeti.",
  },
  {
    path: "/kullanim-kosullari",
    title: "Kullanım koşulları | npmrungame",
    description:
      "npmrungame kullanım koşulları: hesap sorumluluğu ve kabul edilebilir kullanım.",
  },
  {
    path: "/cerez-politikasi",
    title: "Çerez politikası | npmrungame",
    description:
      "npmrungame çerez ve yerel depolama kullanımı: oturum, dil ve tema.",
  },
  {
    path: "/rehber",
    title: "Rehberler | npmrungame",
    description:
      "npmrungame paneli rehberleri: Steam gizlilik, istek listesi ve başarımların görünmesi.",
  },
  {
    path: "/rehber/siralama-algoritmasi",
    title: "Sıralama algoritması nasıl çalışır? | npmrungame",
    description:
      "Keşfet En İyi Oyuncular sıralaması: platin, başarım, platform çarpanı, saat ve oyun sayısı puan formülü.",
  },
  {
    path: "/rehber/steam-gizlilik",
    title: "Steam gizlilik ayarları rehberi | npmrungame",
    description:
      "Steam istek listesi ve başarımların npmrungame’de görünmesi için Game details ve Wishlist’i Public yap — adım adım rehber.",
  },
  {
    path: "/en-cok-oynananlar",
    title: "En Çok Oynanan Oyunlar – Kim Kaç Saat Oynadı? | npmrungame",
    description:
      "npmrungame oyuncularının Steam'de en çok oynadığı oyunlar: Counter-Strike 2, ARC Raiders, Elden Ring ve daha fazlası — kim hangi oyunda kaç saat geçirdi.",
  },
  {
    path: "/top-9",
    title: "Top 9 Oyun Listesi Oluştur | npmrungame",
    description:
      "En sevdiğin 9 oyunu 3×3 karede seç, görsel üret ve paylaş. npmrungame Top 9 stüdyosu.",
  },
  {
    path: "/kesfet",
    title: "Keşfet | npmrungame",
    description:
      "Arkadaşların ne oynuyor, canlı yayınlar ve başarımlar — npmrungame Keşfet akışı.",
  },
  {
    path: "/basla",
    title: "Başla | npmrungame",
    description: "npmrungame paneline başla — kayıt ol veya giriş yap.",
    noIndex: true,
    robots: "noindex, nofollow",
  },
  {
    path: "/auth/login",
    title: "Giriş | npmrungame",
    description:
      "npmrungame paneline giriş yap — oynadıkların, bitirdiklerin, radarın ve Steam özetin seni bekliyor.",
  },
  {
    path: "/auth/register",
    title: "Kayıt ol | npmrungame",
    description:
      "Ücretsiz npmrungame hesabı aç: oyun listelerini kur, Top 9 oluştur, Steam bağla.",
  },
  {
    path: "/top-10",
    title: "Top 9 Stüdyosu | npmrungame",
    description:
      "Kendi Top 9 oyun listeni oluştur ve paylaş — npmrungame paneli.",
    noIndex: true,
    robots: "noindex, nofollow",
  },
  {
    path: "/dashboard",
    title: "Panel | npmrungame",
    description: "Oyun takip paneli.",
    noIndex: true,
    robots: "noindex, nofollow",
  },
];

const ADMIN_NOINDEX: SiteSeoOptions = {
  title: "Yönetim | npmrungame",
  description: "npmrungame yönetim paneli.",
  robots: "noindex, nofollow",
  noIndex: true,
};

export const resolveStaticRouteSeo = (path: string): SiteSeoOptions | null => {
  if (path.startsWith("/admin-login")) {
    return { ...ADMIN_NOINDEX, title: "Admin girişi | npmrungame", path };
  }
  if (path.startsWith("/admin")) {
    return { ...ADMIN_NOINDEX, path };
  }
  if (path.startsWith("/dashboard")) {
    return { ...ADMIN_NOINDEX, title: "Panel | npmrungame", path };
  }
  if (
    path.startsWith("/auth/") &&
    path !== "/auth/login" &&
    path !== "/auth/register"
  ) {
    return { ...ADMIN_NOINDEX, title: "Hesap | npmrungame", path };
  }

  const exact = STATIC_ROUTE_SEO.find((r) => r.path === path);
  if (exact) return exact;

  if (path.startsWith("/game-detail/")) {
    return {
      title: tt("Oyun detayı | npmrungame"),
      description: "Oyun bilgileri, Metacritic, platformlar.",
      path,
      robots: "noindex, nofollow",
      noIndex: true,
    };
  }
  if (path.startsWith("/top-10/") && path !== "/top-10") {
    return {
      title: tt("Top 9 Listesi | npmrungame"),
      description: "Topluluk Top 9 oyun listesi — npmrungame.",
      path,
    };
  }

  return null;
};

/** İngilizcesi de Google'a açık sayfalar (?lang=en). Forum ve rehber yazıları yazıldığı dilde tek adrestir */
const LOCALIZED_EXTRA = ["/kesfet/akis", "/oyun-hediyesi", "/oyun-rehberi"];
export const isLocalizedPath = (path: string) =>
  LOCALIZED_EXTRA.includes(path) || STATIC_ROUTE_SEO.some((r) => r.path === path && !r.noIndex);

/** Paylaşılan link: İngilizce kullananınkine ?lang=en eklenir (önizleme o dilde çıksın) */
export const shareUrl = (url: string) => withLang(url, isEnglish() ? "en" : "tr");

export const buildPageUrl = (path = "/") => {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (normalized === "/") return SITE_URL;
  return `${SITE_URL}${normalized}`;
};

/** Meta description için HTML’den düz metin */
export const stripHtmlForSeo = (html?: string, maxLen = 160) => {
  if (!html) return "";
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
};
