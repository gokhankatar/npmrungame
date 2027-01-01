/**
 * Paylaşım görselleri (WhatsApp, X, Discord, Google): public/og/<dil>/<ad>-v1.jpg, 1200×630.
 * Uygulamalar görseli adresine göre saklar: resim değişirse dosya adındaki sürüm de artar.
 * Sunucu eklentisi de kullanır (server/plugins/shellSeo.ts), o yüzden burada tt yok.
 */
export type OgLang = "tr" | "en";
type OgName = "home" | "discover" | "library" | "achievements" | "top9";

const SITE = "https://www.npmrungame.com";
const VERSION = "v1";

const ALT: Record<OgName, Record<OgLang, string>> = {
  home: { tr: "npmrungame: oyun hayatın tek profilde", en: "npmrungame: your gaming life, one profile" },
  discover: { tr: "npmrungame Keşfet: kim ne oynuyor?", en: "npmrungame Discover: see what others play" },
  library: {
    tr: "npmrungame: beş platform, tek kütüphane. Steam, PlayStation, Xbox, Epic Games, Nintendo",
    en: "npmrungame: five platforms, one library. Steam, PlayStation, Xbox, Epic Games, Nintendo",
  },
  achievements: { tr: "npmrungame: her başarımı takip et", en: "npmrungame: track every achievement" },
  top9: { tr: "npmrungame Top 9: favori 9 oyununu paylaş", en: "npmrungame Top 9: share your 9 favorite games" },
};

/** Adresin başı → görsel; listede olmayan sayfa anasayfa görselini alır */
const BY_PATH: [string, OgName][] = [
  ["/kesfet", "discover"],
  ["/oyuncu", "discover"],
  ["/forum", "discover"],
  ["/en-cok-oynananlar", "discover"],
  ["/top-9", "top9"],
  ["/top-10", "top9"],
  ["/indir", "library"],
  ["/hakkimizda", "library"],
  ["/rehber", "achievements"],
  ["/oyun-rehberi", "achievements"],
  ["/oyun-hediyesi", "achievements"],
];

export function ogImageFor(path: string, lang: OgLang) {
  const name = BY_PATH.find(([p]) => path === p || path.startsWith(`${p}/`))?.[1] ?? "home";
  return { url: `${SITE}/og/${lang}/${name}-${VERSION}.jpg`, alt: ALT[name][lang] };
}

/** Kayıtlı tercih önce gelir; yoksa linkteki ?lang= (önizleme robotları çerez göndermez) */
export function pickLang(cookie: unknown, query: unknown): OgLang {
  const ok = (v: unknown): v is OgLang => v === "tr" || v === "en";
  return ok(cookie) ? cookie : ok(query) ? query : "tr";
}

/** İngilizce adres: aynı sayfa + ?lang=en */
export function withLang(url: string, lang: OgLang) {
  if (lang !== "en") return url;
  const [base, hash] = url.split("#");
  const full = base === SITE ? `${SITE}/` : base!;
  return `${full}${full.includes("?") ? "&" : "?"}lang=en${hash ? `#${hash}` : ""}`;
}
