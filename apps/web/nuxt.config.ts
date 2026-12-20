import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";

const rootDir = dirname(fileURLToPath(import.meta.url));
const pkgVersion = (() => {
  try {
    const pkg = JSON.parse(
      readFileSync(resolve(rootDir, "package.json"), "utf8")
    );
    return String(pkg.version || "1.3.0");
  } catch {
    return "1.3.0";
  }
})();

export default defineNuxtConfig({
  compatibilityDate: "2025-07-15",
  // Alt klasörlerdeki yardımcılar da otomatik içe aktarılsın (Nuxt varsayılanı yalnızca en üst klasör)
  imports: { dirs: ["composables/**", "utils/**"] },
  modules: [
    "@pinia/nuxt",
    "pinia-plugin-persistedstate/nuxt",
    "nuxt-lodash",
    "vuetify-nuxt-module",
    "nuxt-swiper",
    "@sentry/nuxt/module",
    "@vite-pwa/nuxt",
  ],
  pwa: {
    registerType: "autoUpdate",
    strategies: "generateSW",
    manifest: {
      name: "npmrungame",
      short_name: "npmrungame",
      description:
        "Oyun takip uygulaması — oyunlar, başarımlar, oynama süreleri, Steam, PSN, Xbox ve topluluk keşfi.",
      theme_color: "#0D1421",
      background_color: "#070B14",
      display: "standalone",
      lang: "tr",
      start_url: "/",
      scope: "/",
      id: "/",
      categories: ["games", "entertainment", "social"],
      icons: [
        {
          src: "/pwa/icon-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/pwa/icon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any",
        },
        {
          src: "/pwa/maskable-192.png",
          sizes: "192x192",
          type: "image/png",
          purpose: "maskable",
        },
        {
          src: "/pwa/maskable-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "maskable",
        },
      ],
    },
    // v0.10 API: workbox (v2’deki generateSW değil)
    workbox: {
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      // SSR: navigasyon fallback yok — sadece asset/runtime cache
      navigateFallback: undefined,
      globPatterns: ["**/*.{js,css,html,png,svg,ico,webp,jpg,jpeg,woff2}"],
      runtimeCaching: [
        {
          urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
          handler: "CacheFirst",
          options: {
            cacheName: "google-fonts-css",
            expiration: {
              maxEntries: 8,
              maxAgeSeconds: 60 * 60 * 24 * 365,
            },
          },
        },
        {
          urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
          handler: "CacheFirst",
          options: {
            cacheName: "google-fonts-webfonts",
            expiration: {
              maxEntries: 24,
              maxAgeSeconds: 60 * 60 * 24 * 365,
            },
          },
        },
        {
          urlPattern: ({ request }) => request.destination === "image",
          handler: "StaleWhileRevalidate",
          options: {
            cacheName: "images",
            expiration: {
              maxEntries: 120,
              maxAgeSeconds: 60 * 60 * 24 * 30,
            },
          },
        },
      ],
    },
    client: {
      installPrompt: true,
      periodicSyncForUpdates: 3600,
    },
    // Dev SW, navigateFallback "/" yüzünden yenilemede her sayfayı anasayfaya
    // düşürüyordu (örn. /dashboard → /). Dev'de kapalı; PWA'yı build/preview'da test et.
    devOptions: {
      enabled: false,
      suppressWarnings: true,
      type: "module",
    },
  },
  sentry: {
    org: "npmrungame",
    project: "npmrungame-nuxt",
    authToken: process.env.SENTRY_AUTH_TOKEN,
  },
  sourcemap: {
    client: "hidden",
  },
  runtimeConfig: {
    rawg_api_key: process.env.API_KEY,
    twitch_client_id: process.env.TWITCH_CLIENT_ID,
    twitch_client_secret: process.env.TWITCH_CLIENT_SECRET,
    youtube_api_key: process.env.YOUTUBE_API_KEY,
    youtube_channel_id: process.env.YOUTUBE_CHANNEL_ID,
    youtube_oauth_client_id: process.env.YOUTUBE_OAUTH_CLIENT_ID,
    youtube_oauth_client_secret: process.env.YOUTUBE_OAUTH_CLIENT_SECRET,
    xbox_oauth_client_id: process.env.XBOX_OAUTH_CLIENT_ID,
    xbox_oauth_client_secret: process.env.XBOX_OAUTH_CLIENT_SECRET,
    adminPassw: process.env.ADMIN_PASSWORD_KEY,
    mail: process.env.MAIL,
    mail_password: process.env.MAIL_PASSWORD,
    itad_api_key: process.env.ITAD_API_KEY,
    /** GA4 Data API (owner trafik sayfası) — servis hesabı */
    ga4_property_id: process.env.GA4_PROPERTY_ID,
    ga4_client_email: process.env.GA4_CLIENT_EMAIL,
    ga4_private_key: process.env.GA4_PRIVATE_KEY,
    /** Alternatif: kendi Google hesabınla alınmış yenileme anahtarı (OAuth) */
    ga4_refresh_token: process.env.GA4_REFRESH_TOKEN,
    ga4_oauth_client_id: process.env.GA4_OAUTH_CLIENT_ID,
    ga4_oauth_client_secret: process.env.GA4_OAUTH_CLIENT_SECRET,
    // Epic/Nintendo companion senkronu (varsayılan KAPALI; açık için ENABLE_COMPANION_SYNC=true)
    enableCompanionSync: process.env.ENABLE_COMPANION_SYNC === "true",
    steam_web_api_key:
      process.env.STEAM_WEB_API_KEY || process.env.STEAM_API_KEY,
    /** Keşfet başarım worker — POST /api/cron/discover-achievements */
    cronSecret: process.env.CRON_SECRET,
    public: {
      firebaseApiKey: process.env.FIREBASE_API_KEY,
      supabaseUrl: process.env.SUPABASE_URL,
      supabaseKey: process.env.SUPABASE_KEY,
      siteUrl: "https://www.npmrungame.com",
      sentryDsn: process.env.NUXT_PUBLIC_SENTRY_DSN || "",
      /** GA4 ölçüm kimliği (G-XXXXXXX). Varsayılan: Firebase projesine bağlı web akışı */
      gaMeasurementId: process.env.NUXT_PUBLIC_GA_ID || "G-QGB9W2XWD9",
      appVersion: pkgVersion,
      /** firestore | closed | api (app/utils/games/listStore.ts); çalışırken NUXT_PUBLIC_LISTS_BACKEND ile değişir */
      listsBackend: "firestore",
      /** firestore | closed | api (app/utils/social/chatStore.ts); NUXT_PUBLIC_CHAT_BACKEND */
      chatBackend: "firestore",
      /** Canlı bağlantı adresi (NUXT_PUBLIC_WS_URL); boşsa sitenin kendi adresi + /ws */
      wsUrl: "",
    },
  },
  app: {
    head: {
      htmlAttrs: { lang: "tr" },
      charset: "utf-8",
      viewport:
        "width=device-width, initial-scale=1, viewport-fit=cover",
      title: "Oyun Takip Uygulaması | npmrungame",
      meta: [
        {
          name: "description",
          content:
            "Oyun takip uygulaması: Steam, PlayStation ve Xbox oyunlarını, başarımlarını ve oynama sürelerini tek panelde takip et. Oyuncu kartı, Top 9 ve oyuncu kıyaslama. Ücretsiz — npmrungame.",
        },
        {
          name: "keywords",
          content:
            "oyun takip, oyun takip uygulaması, oyun takip programı, oyun takip sitesi, oyun başarım takibi, oyun süresi takibi, steam oyun takip, oyun listesi, oyuncu kartı, npmrungame",
        },
        { name: "robots", content: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" },
        { name: "theme-color", content: "#0D1421" },
        { name: "mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-capable", content: "yes" },
        { name: "apple-mobile-web-app-status-bar-style", content: "black" },
        { name: "apple-mobile-web-app-title", content: "npmrungame" },
        { name: "googlebot", content: "index, follow, max-image-preview:large" },
        { property: "og:site_name", content: "npmrungame" },
        { property: "og:locale", content: "tr_TR" },
        { property: "og:type", content: "website" },
        {
          property: "og:title",
          content: "Oyun Takip Uygulaması | npmrungame",
        },
        {
          property: "og:description",
          content:
            "Oyun takip uygulaması: oyunlarını, başarımlarını ve oynama sürelerini tek panelde takip et, oyuncu kartını paylaş, diğer oyuncularla kıyasla.",
        },
        { property: "og:url", content: "https://www.npmrungame.com" },
        { property: "og:image", content: "https://www.npmrungame.com/og-image-v3.jpg" },
        { property: "og:image:secure_url", content: "https://www.npmrungame.com/og-image-v3.jpg" },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        {
          property: "og:image:alt",
          content: "npmrungame — oyun takip uygulaması: oyunlar, başarımlar, oynama süresi ve oyuncu kartı",
        },
        { name: "twitter:card", content: "summary_large_image" },
        {
          name: "twitter:title",
          content: "Oyun Takip Uygulaması | npmrungame",
        },
        {
          name: "twitter:description",
          content:
            "Oyun takip uygulaması: oyunlarını, başarımlarını ve oynama sürelerini tek panelde takip et, oyuncu kartını paylaş, diğer oyuncularla kıyasla.",
        },
        { name: "twitter:image", content: "https://www.npmrungame.com/og-image-v3.jpg" },
      ],
      link: [
        { rel: "icon", type: "image/x-icon", href: "/favicon.ico", sizes: "any" },
        { rel: "icon", type: "image/png", href: "/favicon-32.png", sizes: "32x32" },
        { rel: "icon", type: "image/png", href: "/favicon-48.png", sizes: "48x48" },
        {
          rel: "apple-touch-icon",
          href: "/pwa/apple-touch-icon.png",
          sizes: "180x180",
        },
        { rel: "canonical", href: "https://www.npmrungame.com" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,100..900;1,100..900&display=swap",
        },
      ],
      script: [
        {
          // Yüklü uygulama (PWA) girişli kullanıcıda tanıtım sayfası yerine panelle açılsın.
          // Sayfa çizilmeden çalışır; sadece ilk açılışta, sonra "/" normal gezilebilir.
          // İpucu (npmrungame.in) useAuthReady'de yazılır; yoksa 5.pwa-home eklentisi tamamlar.
          innerHTML: `(function(){try{var m=window.matchMedia;if(!(navigator.standalone===true||m('(display-mode: standalone)').matches||m('(display-mode: window-controls-overlay)').matches))return;if(sessionStorage.getItem('npmrungame.launched'))return;sessionStorage.setItem('npmrungame.launched','1');if(location.pathname!=='/')return;if(localStorage.getItem('npmrungame.in')==='1')location.replace('/dashboard');else window.__pwaHome=true;}catch(e){}})();`,
          tagPosition: "head",
        },
        {
          // FOUC + cookie: SSR ile aynı temayı paylaş (hydration mismatch önler)
          // FOUC: html.dark + --app-bg hemen (Vuetify/Vue gelmeden soft light bg; 1sn parlama önler)
          innerHTML: `(function(){try{var k='npmrungame-theme',rk='npmrungame-theme-resolved';var p=localStorage.getItem(k)||'system';var d=p==='dark'||(p==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=d?'dark':'light';var bg=d?'#070b14':'#f5f7fa';var root=document.documentElement;root.classList.toggle('dark',d);root.classList.toggle('wide',localStorage.getItem('npmrungame-wide')==='1');root.style.colorScheme=r;root.style.backgroundColor=bg;root.style.setProperty('--app-bg',bg);document.cookie=k+'='+encodeURIComponent(p)+';path=/;max-age=31536000;samesite=lax';document.cookie=rk+'='+r+';path=/;max-age=31536000;samesite=lax';var l=localStorage.getItem('npmrungame-locale');if(l==='tr'||l==='en'){root.lang=l;document.cookie='npmrungame-locale='+l+';path=/;max-age=31536000;samesite=lax';}}catch(e){}})();`,
          tagPosition: "head",
        },
      ],
    },
  },
  lodash: {
    prefix: "_",
    prefixSkip: ["string"],
    upperAfterPrefix: false,
    exclude: ["map"],
    alias: [
      ["camelCase", "stringToCamelCase"],
      ["kebabCase", "stringToKebab"],
      ["isDate", "isLodashDate"],
    ],
  },
  css: ["~/assets/css/tailwind.css", "~/assets/css/main.css"],
  vuetify: {
    vuetifyOptions: {
      theme: {
        defaultTheme: "dark",
        themes: {
          light: {
            dark: false,
            colors: {
              background: "#f5f7fa",
              surface: "#ffffff",
              surfaceBright: "#ffffff",
              surfaceLight: "#f1f4f8",
              primary: "#2563EB",
              secondary: "#64748B",
              error: "#DC2626",
              info: "#0284C7",
              success: "#2563EB",
              warning: "#D97706",
            },
          },
          dark: {
            dark: true,
            colors: {
              background: "#070B14",
              surface: "#0C1220",
              primary: "#69F0AE",
              secondary: "#D1D1D1",
              error: "#CF6679",
              info: "#2196F3",
              success: "#4CAF50",
              warning: "#FB8C00",
            },
          },
        },
      },
    },
  },
  // packages/shared dosyaları birbirini .ts uzantısıyla çağırır (api tarafı derlenince .js olur)
  typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } },
  nitro: {
    typescript: { tsConfig: { compilerOptions: { allowImportingTsExtensions: true } } },
    // Vercel Hobby üst sınırı 60 sn — Keşfet cron'u 40 sn bütçeyle çalışır
    vercel: { functions: { maxDuration: 60 } },
  },
  devtools: { enabled: false },
  devServer: {
    host: "0.0.0.0",
    port: 4000,
    cors: { origin: "*" },
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      allowedHosts: true,
      // Aynı port üzerinden HMR — ayrı 24678 çakışmasını önler
      hmr: {
        protocol: "ws",
        host: "localhost",
        port: 4000,
        clientPort: 4000,
      },
    },
  },
  routeRules: {
    // Panel layout auth-gated
    "/dashboard/**": { ssr: false },
    "/top-10": { ssr: false },
    "/top-10/**": { ssr: false },
    // Sayfada definePageMeta({ ssr: false }) yazıyor ama Nuxt onu okumaz →
    // sunucu "bulunamadı" çiziyor, istemci yükleniyor → hydration hatası
    "/oyuncu/**": { ssr: false },
    "/game-detail/**": { ssr: false },
    "/auth/steam/callback": { ssr: false },
    "/auth/xbox/callback": { ssr: false },
    "/auth/youtube/callback": { ssr: false },
    // Eski marketing URL'leri → panel
    "/about": { redirect: "/dashboard" },
    "/blogs": { redirect: "/dashboard" },
    "/blogs/**": { redirect: "/dashboard" },
    "/contact": { redirect: "/iletisim" },
    "/recommend-games": { redirect: "/dashboard" },
    "/completed-games": { redirect: "/dashboard/completed" },
    "/radarimdaki-oyunlar": { redirect: "/dashboard/radar" },
    "/to-play-games": { redirect: "/dashboard/radar" },
    "/dashboard/to-play": { redirect: "/dashboard/radar" },
    "/cikacak-oyunlar": { redirect: "/dashboard/radar" },
    "/discover": { redirect: "/dashboard" },
    "/discover/**": { redirect: "/dashboard" },
    "/profile/**": { redirect: "/dashboard/account" },
    "/dashboard/top9": { redirect: "/top-10" },
  },
});


