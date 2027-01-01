import {
  buildPageUrl,
  isLocalizedPath,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  resolveStaticRouteSeo,
  SITE_NAME,
  type SiteSeoOptions,
} from "~/utils/site/siteSeo";
import { ogImageFor, withLang } from "~/utils/site/ogImages";

const overrideStateKey = "site-seo-override";

/** Sayfa, verisi gelince kendi SEO'sunu yazar (ör. Top 9 listesi) */
export const usePageSeo = () => {
  const state = useState<SiteSeoOptions | null>(overrideStateKey, () => null);
  return {
    setPageSeo: (options: SiteSeoOptions | null) => {
      state.value = options;
    },
  };
};

/**
 * Bütün sayfaların ortak SEO'su (app.vue'da bir kez). Sayfalardan önce çalışır:
 * sayfanın kendi useSeoMeta'sı bunu ezer, yazmadıkları buradan gelir.
 */
export const useSiteSeo = () => {
  const route = useRoute();
  const override = useState<SiteSeoOptions | null>(overrideStateKey, () => null);
  const locale = useState<string>(LOCALE_STATE);

  watch(
    () => route.path,
    () => {
      override.value = null;
    }
  );

  const seo = headText(() => {
    const path = route.path.replace(/\/+$/, "") || "/";
    const own = override.value ?? resolveStaticRouteSeo(path);
    const lang = locale.value === "en" ? "en" : "tr";
    const page = buildPageUrl(own?.path ?? path);
    const localized = isLocalizedPath(path);
    const og = ogImageFor(path, lang);
    return {
      lang,
      page,
      localized,
      // Dil linkte durur: paylaşılan İngilizce sayfanın önizlemesi de İngilizce çıksın
      url: localized ? withLang(page, lang) : page,
      title: own ? tt(own.title) : undefined,
      description: own?.description ? tt(own.description) : undefined,
      robots: own ? (own.robots ?? (own.noIndex ? "noindex, nofollow" : "index, follow, max-image-preview:large, max-snippet:-1")) : undefined,
      type: own?.type ?? ("website" as const),
      image: own?.image ?? og.url,
      imageAlt: own?.imageAlt ?? og.alt,
      // Oyun kapağı 1200×630 değil: ölçü yalnızca kendi görselimizde yazılır
      ownImage: !own?.image,
    };
  });

  useSeoMeta({
    title: () => seo().title,
    description: () => seo().description,
    robots: () => seo().robots,
    ogType: () => seo().type,
    ogUrl: () => seo().url,
    ogSiteName: SITE_NAME,
    ogLocale: () => (seo().lang === "en" ? "en_US" : "tr_TR"),
    ogLocaleAlternate: () => (seo().localized ? [seo().lang === "en" ? "tr_TR" : "en_US"] : undefined),
    ogImage: () => seo().image,
    ogImageWidth: () => (seo().ownImage ? OG_IMAGE_WIDTH : undefined),
    ogImageHeight: () => (seo().ownImage ? OG_IMAGE_HEIGHT : undefined),
    ogImageAlt: () => seo().imageAlt,
    twitterCard: "summary_large_image",
    twitterImage: () => seo().image,
    twitterImageAlt: () => seo().imageAlt,
  });

  useHead({
    htmlAttrs: { lang: locale },
    link: () => [
      { rel: "canonical", href: seo().url },
      ...(seo().localized
        ? [
            { key: "alt-tr", rel: "alternate", hreflang: "tr", href: seo().page },
            { key: "alt-en", rel: "alternate", hreflang: "en", href: withLang(seo().page, "en") },
            { key: "alt-def", rel: "alternate", hreflang: "x-default", href: seo().page },
          ]
        : []),
    ],
  });
};
