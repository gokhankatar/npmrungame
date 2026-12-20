/**
 * PWA: yeni sürümü uygulama ÖNE GELDİĞİNDE kontrol et.
 *
 * @vite-pwa/nuxt (registerType: autoUpdate) yalnızca açılışta ve saatte bir
 * kontrol ediyordu; telefonda arka planda açık kalan uygulama günlerce eski
 * sürümde kalabiliyordu. Sekme/uygulama görünür olunca (en fazla dakikada bir)
 * registration.update() çağrılır; yeni service worker kontrolü aldığında
 * autoUpdate sayfayı kendisi yeniler.
 */
export default defineNuxtPlugin(() => {
  if (import.meta.dev || !("serviceWorker" in navigator)) return;

  let lastCheck = 0;
  const MIN_GAP_MS = 60_000;

  async function check() {
    const now = Date.now();
    if (now - lastCheck < MIN_GAP_MS) return;
    lastCheck = now;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg?.update();
    } catch {
      /* çevrimdışı vb. — bir sonraki sefer */
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void check();
  });
  window.addEventListener("focus", () => void check());
  window.addEventListener("online", () => void check());
});
