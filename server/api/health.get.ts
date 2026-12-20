/** Konteyner ve izleme için hafif sağlık kontrolü: dış servise ve veritabanına gitmez */
export default defineEventHandler((event) => {
  setHeader(event, "cache-control", "no-store");
  return { ok: true, version: useRuntimeConfig().public.appVersion };
});
