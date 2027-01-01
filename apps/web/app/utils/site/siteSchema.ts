import { footer_social_links } from "~/utils/site/Footer_Links";
import {
  buildPageUrl,
  SITE_NAME,
  SITE_URL,
} from "~/utils/site/siteSeo";
import { ogImageFor } from "~/utils/site/ogImages";

export type NavSchemaItem = {
  name: string;
  path: string;
  description?: string;
};

/** Google sitelink adayları — crawlable, anlamlı iç linkler */
export const MAIN_NAV_SCHEMA: NavSchemaItem[] = [
  {
    name: "Anasayfa",
    path: "/",
    description:
      "npmrungame oyun takip uygulaması anasayfası: oyunlar, başarımlar ve oynama süreleri.",
  },
  {
    name: "Hakkımızda",
    path: "/hakkimizda",
    description: "npmrungame oyun takip uygulaması ve özellikleri hakkında.",
  },
  {
    name: "Windows uygulaması",
    path: "/indir",
    description: "npmrungame masaüstü uygulamasını indir.",
  },
  {
    name: "Türkçe Çeviri",
    path: "/turkce-altyazi",
    description: "Türkçesi olmayan oyunların menüleri ve altyazıları Türkçe: Windows uygulamamızla ya da yamayla.",
  },
  {
    name: "İletişim",
    path: "/iletisim",
    description: "Öneri, işbirliği veya soru için iletişim formu.",
  },
  {
    name: "Gizlilik",
    path: "/gizlilik",
    description: "Veri kullanımı ve hesap güvenliği özeti.",
  },
  {
    name: "Kullanım koşulları",
    path: "/kullanim-kosullari",
    description: "Hizmet kuralları ve kabul edilebilir kullanım.",
  },
  {
    name: "Çerez politikası",
    path: "/cerez-politikasi",
    description: "Çerez ve yerel depolama kullanımı.",
  },
  {
    name: "Rehberler",
    path: "/rehber",
    description: "Steam gizlilik ve panel kullanım rehberleri.",
  },
  {
    name: "Sıralama algoritması",
    path: "/rehber/siralama-algoritmasi",
    description: "Keşfet En İyi Oyuncular sıralama puanı nasıl hesaplanır.",
  },
  {
    name: "Steam gizlilik",
    path: "/rehber/steam-gizlilik",
    description:
      "İstek listesi ve başarımlar için Steam gizlilik ayarları rehberi.",
  },
  {
    name: "En çok oynananlar",
    path: "/en-cok-oynananlar",
    description: "npmrungame oyuncularının en çok oynadığı oyunlar ve kim kaç saat oynadı.",
  },
  {
    name: "Top 9",
    path: "/top-9",
    description: "En sevdiğin 9 oyunu seç, görsel üret ve paylaş.",
  },
  {
    name: "Giriş",
    path: "/auth/login",
    description: "Kişisel oyun takip paneline giriş yap.",
  },
  {
    name: "Kayıt ol",
    path: "/auth/register",
    description: "Ücretsiz hesap oluştur ve kütüphaneni kur.",
  },
];

export const buildSiteSchemaGraph = () => {
  const sameAs = footer_social_links
    .map((s) => s.link)
    .filter((url) => url.startsWith("http"));

  const itemListElements = MAIN_NAV_SCHEMA.map((item, index) => ({
    "@type": "SiteNavigationElement",
    position: index + 1,
    name: item.name,
    description: item.description,
    url: buildPageUrl(item.path),
  }));

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: SITE_NAME,
        alternateName: ["npm run game", "npmrungame YouTube"],
        url: SITE_URL,
        logo: {
          "@type": "ImageObject",
          url: `${SITE_URL}/media/brand/oyuntakip-logo.png`,
          width: 360,
          height: 360,
        },
        image: ogImageFor("/", "tr").url,
        description:
          "Oyun takip uygulaması: tüm platformlardaki oyunlar, başarımlar ve oynama süreleri tek panelde; oyuncu kartı, Top 9 ve oyuncu kıyaslama.",
        sameAs,
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        url: SITE_URL,
        name: SITE_NAME,
        alternateName: ["npm run game", "OyunTakip", "Oyun Takip Uygulaması"],
        description:
          "Oyun takip uygulaması: oynadıkların, bitirdiklerin, başarımların, oynama sürelerin, Steam hub ve Top 9 listelerin.",
        inLanguage: ["tr-TR", "en"],
        publisher: { "@id": `${SITE_URL}/#organization` },
        potentialAction: {
          "@type": "ReadAction",
          target: SITE_URL,
        },
      },
      {
        "@type": "ItemList",
        "@id": `${SITE_URL}/#main-navigation`,
        name: "npmrungame ana menü",
        description: "Anasayfa, hakkımızda, Top 9, giriş ve kayıt.",
        numberOfItems: MAIN_NAV_SCHEMA.length,
        itemListElement: itemListElements,
      },
      ...MAIN_NAV_SCHEMA.map((item) => ({
        "@type": "WebPage",
        "@id": `${buildPageUrl(item.path)}#webpage`,
        url: buildPageUrl(item.path),
        name: item.name,
        description: item.description,
        isPartOf: { "@id": `${SITE_URL}/#website` },
        about: { "@id": `${SITE_URL}/#organization` },
        primaryImageOfPage: {
          "@type": "ImageObject",
          url: ogImageFor(item.path, "tr").url,
        },
      })),
    ],
  };
};

export const buildBreadcrumbSchema = (
  crumbs: { name: string; path: string }[]
) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: crumbs.map((c, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: c.name,
    item: buildPageUrl(c.path),
  })),
});
