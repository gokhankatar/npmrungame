/**
 * Konteyner girişi. Nuxt, runtimeConfig değerlerini çalışırken yalnızca NUXT_* adlarından okur;
 * bizim ortam değişkenlerimizin adları farklı. Burada eşlenir, böylece anahtarlar imaja gömülmez.
 * nuxt.config.ts → runtimeConfig'e yeni anahtar eklersen buraya da ekle.
 */

import { existsSync } from "node:fs";

/** runtimeConfig anahtarı (NUXT_ eksiz) → bizim .env adımız; aynıysa listede yalnızca adı geçer */
const SAME = [
  "TWITCH_CLIENT_ID",
  "TWITCH_CLIENT_SECRET",
  "YOUTUBE_API_KEY",
  "YOUTUBE_CHANNEL_ID",
  "YOUTUBE_OAUTH_CLIENT_ID",
  "YOUTUBE_OAUTH_CLIENT_SECRET",
  "XBOX_OAUTH_CLIENT_ID",
  "XBOX_OAUTH_CLIENT_SECRET",
  "MAIL",
  "MAIL_PASSWORD",
  "ITAD_API_KEY",
  "GA4_PROPERTY_ID",
  "GA4_CLIENT_EMAIL",
  "GA4_PRIVATE_KEY",
  "GA4_REFRESH_TOKEN",
  "GA4_OAUTH_CLIENT_ID",
  "GA4_OAUTH_CLIENT_SECRET",
  "ENABLE_COMPANION_SYNC",
  "STEAM_WEB_API_KEY",
  "CRON_SECRET",
];
const RENAMED = {
  NUXT_RAWG_API_KEY: "API_KEY",
  NUXT_ADMIN_PASSW: "ADMIN_PASSWORD_KEY",
  NUXT_PUBLIC_FIREBASE_API_KEY: "FIREBASE_API_KEY",
  NUXT_PUBLIC_SUPABASE_URL: "SUPABASE_URL",
  NUXT_PUBLIC_SUPABASE_KEY: "SUPABASE_KEY",
  NUXT_PUBLIC_GA_MEASUREMENT_ID: "NUXT_PUBLIC_GA_ID",
};

const env = process.env;

// Compose secret'ı (.env biçiminde). Ortamda zaten olan değeri ezmez.
const ENV_FILE = env.APP_ENV_FILE || "/run/secrets/app_env";
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

if (!env.STEAM_WEB_API_KEY && env.STEAM_API_KEY) env.STEAM_WEB_API_KEY = env.STEAM_API_KEY;

const pairs = [...SAME.map((k) => [`NUXT_${k}`, k]), ...Object.entries(RENAMED)];
for (const [target, source] of pairs) {
  if (!env[target] && env[source]) env[target] = env[source];
}

const missing = [
  "FIREBASE_API_KEY",
  "FIREBASE_ADMIN_CLIENT_EMAIL",
  "FIREBASE_ADMIN_PRIVATE_KEY",
  "CRON_SECRET",
].filter((k) => !env[k]);
if (missing.length) console.warn("[start] eksik ortam değişkeni:", missing.join(", "));

await import("./.output/server/index.mjs");
