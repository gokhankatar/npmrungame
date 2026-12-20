import * as Sentry from "@sentry/nuxt";

const isDev = process.env.NODE_ENV !== "production";

Sentry.init({
  dsn: process.env.NUXT_PUBLIC_SENTRY_DSN,

  environment: isDev ? "development" : "production",

  integrations: [
    Sentry.replayIntegration({
      // Mesaj, e-posta, ad gibi bilgiler hata kaydına girmesin
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
    }),
  ],

  tracesSampleRate: isDev ? 1.0 : 0.2,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,

  beforeSend(event) {
    // PSN / Steam secret alanlarını event’ten temizle
    const scrub = (v: unknown) => {
      if (!v || typeof v !== "object") return;
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
        const key = k.toLowerCase();
        if (
          key.includes("token") ||
          key.includes("npsso") ||
          key.includes("password") ||
          key.includes("secret") ||
          key.includes("apikey") ||
          key.includes("api_key")
        ) {
          (v as Record<string, unknown>)[k] = "[Filtered]";
        } else if (val && typeof val === "object") {
          scrub(val);
        }
      }
    };
    scrub(event.request);
    scrub(event.extra);
    scrub(event.contexts);
    return event;
  },
});
