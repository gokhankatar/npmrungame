/** Forum sayfalarının ortak parçaları: türler, tarih, hata metni, SEO */
import type { ForumKind } from "~/utils/forum/forum";
import { quizErrorCode } from "~/composables/quiz/useQuiz";
import { formatNotifFull, formatNotifTime } from "~/utils/social/notifTime";
import { buildPageUrl, SITE_NAME } from "~/utils/site/siteSeo";

/** Tür görselleri (IGDB): Portal 2, Outer Wilds, It Takes Two, Rayman Legends. {s} yerine boyut gelir */
const ART = "https://images.igdb.com/igdb/image/upload/{s}";
export const FORUM_KIND_META: Record<ForumKind, { icon: string; label: string; tone: string; hint: string; art: string; page: string; seo: string; desc: string }> = {
  soru: { icon: "mdi-comment-question-outline", label: "Soru", tone: "#38bdf8", hint: "Takıldığın yer, hata, ne almalıyım", art: `${ART}/rvrge8js7xnhr4z1vrbk.jpg`, page: "Oyun Soruları", seo: "Oyun soruları ve cevapları: takıldığın yeri sor", desc: "Oyunda takıldığın bölüm, hata ya da hangi oyunu alacağın: sorunu yaz, oyuncular cevaplasın." },
  tartisma: { icon: "mdi-forum-outline", label: "Tartışma", tone: "#a78bfa", hint: "Oyunlar, haberler, görüşler", art: `${ART}/t794u9kjqyfxhgvl5o2y.jpg`, page: "Oyun Tartışmaları", seo: "Oyun tartışmaları: yorumlar, haberler ve görüşler", desc: "Yeni oyunlar, haberler ve incelemeler hakkında oyuncuların yorumları. Görüşünü yaz, tartışmaya katıl." },
  coop: { icon: "mdi-account-multiple-plus-outline", label: "Co-op arkadaşı arıyorum", tone: "#34d399", hint: "Oyun, platform ve saatini yaz", art: `${ART}/ar4mbg.jpg`, page: "Co-op Arkadaşı Bul", seo: "Co-op oyun arkadaşı bul: birlikte oynayacak oyuncular", desc: "Birlikte oyun oynayacak arkadaş arayanların ilanları. Oyununu, platformunu ve saatini yaz, takımını kur." },
  ceviri: { icon: "mdi-translate", label: "Türkçe çeviri", tone: "#fb923c", hint: "Çeviriler, yamalar ve istekler", art: `${ART}/t8zhedgdwoileoam4wia.jpg`, page: "Türkçe Oyun Çevirileri", seo: "Türkçe oyun çevirileri ve yamalar: sorular ve istekler", desc: "Oyunlara Türkçe çeviri, yama kurulumu ve çeviri istekleri üzerine sorular ve cevaplar." },
};

const ERRORS: Record<string, string> = {
  title_short: "Başlık en az 8 harf olmalı.",
  title_long: "Başlık en fazla 140 harf olabilir.",
  body_short: "Yazın çok kısa, biraz daha anlat.",
  body_long: "Yazın çok uzun, biraz kısalt.",
  reason_short: "Nedenini kısaca yaz.",
  reason_long: "Nedenini 300 harfi geçmeden yaz.",
  daily_limit: "Bugünkü konu açma hakkın doldu, yarın yeniden açabilirsin.",
  duplicate_post: "Bu yazıyı zaten gönderdin.",
  rate_limited: "Biraz yavaşla, bir dakika sonra tekrar dene.",
  topic_locked: "Bu konu kilitli, yeni yazı eklenemiyor.",
  topic_has_replies: "Cevap yazılmış konu silinemez. Gerekirse şikâyet et, biz bakalım.",
  topic_not_found: "Bu konu artık yok.",
  post_not_found: "Bu yazı artık yok.",
  own_post: "Kendi yazın için bunu yapamazsın.",
  unauthorized: "Oturumun kapanmış, yeniden giriş yap.",
};

export function useForum() {
  const { locale } = useAppLocale();
  /** Sunucu ile tarayıcı aynı anı kullanır; yoksa "3 dk önce" yazıları uyuşmaz */
  const now = useState("forum-now", () => Date.now());
  onMounted(() => (now.value = Date.now()));
  const loc = computed(() => (locale.value === "en" ? "en" : "tr"));
  return {
    ago: (iso: string) => formatNotifTime(Date.parse(iso), loc.value, now.value),
    fullDate: (iso: string) => formatNotifFull(Date.parse(iso), loc.value),
    errorText: (e: unknown) => tt(ERRORS[quizErrorCode(e)] ?? "Şu an olmadı, birazdan tekrar dene."),
  };
}

type ForumSeo = {
  title: string;
  description: string;
  path: string;
  index: boolean;
  image?: string | null;
  crumbs: { name: string; path: string }[];
  /** Sayfanın kendi schema.org nesnesi */
  schema?: Record<string, unknown> | null;
  article?: { published: string; modified: string };
};
/** Başlık, açıklama, canonical, paylaşım görseli ve zengin sonuç verisi (konum yolu + sayfanın nesnesi) */
export function useForumSeo(read: () => ForumSeo) {
  const o = headText(read);
  // Görsel yoksa sitenin paylaşım görseli kalır (useSiteSeo)
  const image = () => o().image?.replace("t_720p", "t_1080p") || undefined;
  useSeoMeta({
    title: () => o().title,
    description: () => o().description,
    robots: () => (o().index ? "index, follow, max-image-preview:large, max-snippet:-1" : "noindex, follow"),
    ogTitle: () => o().title,
    ogDescription: () => o().description,
    ogUrl: () => buildPageUrl(o().path),
    ogType: () => (o().article ? "article" : "website"),
    ogSiteName: SITE_NAME,
    ogImage: image,
    ogImageAlt: () => o().title,
    articlePublishedTime: () => o().article?.published,
    articleModifiedTime: () => o().article?.modified,
    twitterCard: "summary_large_image",
    twitterTitle: () => o().title,
    twitterDescription: () => o().description,
    twitterImage: image,
  });
  useHead(() => {
    const { path, index, crumbs, schema } = o();
    const list = { "@type": "BreadcrumbList", itemListElement: [{ name: SITE_NAME, path: "/" }, ...crumbs].map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: buildPageUrl(c.path) })) };
    return {
      link: [{ rel: "canonical", href: buildPageUrl(path) }],
      // Üyenin yazısı da burada: "<" kaçırılır ki script etiketi kapatılamasın
      script: index ? [{ type: "application/ld+json", innerHTML: JSON.stringify({ "@context": "https://schema.org", "@graph": [list, ...(schema ? [{ url: buildPageUrl(path), ...schema }] : [])] }).replace(/</g, "\\u003c") }] : [],
    };
  });
}
