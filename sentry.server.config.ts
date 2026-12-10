import * as Sentry from "@sentry/nuxt";

const isProd = process.env.NODE_ENV === "production";

Sentry.init({
  dsn: process.env.NUXT_PUBLIC_SENTRY_DSN,

  environment: isProd ? "production" : "development",

  tracesSampleRate: isProd ? 0.2 : 1.0,

  beforeSend(event) {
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
