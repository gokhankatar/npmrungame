import { buildSiteSchemaGraph } from "~/utils/site/siteSchema";

/**
 * Site geneli yapılandırılmış veri (JSON-LD) — yalnızca <head>'e yazar.
 *
 * Eskiden boş şablonlu bir bileşendi (Site_JsonLd.vue). Üretim derlemesinde
 * şablondaki yorum silinince sunucu hiç düğüm üretmiyor, istemci yer tutucu
 * bekliyordu → her SSR sayfasında "Hydration completed but contains
 * mismatches". Görünür içeriği olmadığı için composable olarak çağrılır.
 */
export function useSiteJsonLd() {
  const schemaJson = JSON.stringify(buildSiteSchemaGraph());
  useHead({
    script: [
      {
        key: "site-jsonld",
        type: "application/ld+json",
        innerHTML: schemaJson,
      },
    ],
  });
}
