/**
 * Yalnızca geliştirme: eskiden kayıtlı kalmış service worker'ları (ve cache'lerini) temizler.
 * Dev SW, yenilemede sayfaları anasayfaya düşürüyordu ve eski arayüzü cache'den sunuyordu.
 * Temizlik yapıldıysa sayfayı bir kez yeniler.
 */
export default defineNuxtPlugin(async () => {
  if (!import.meta.dev) return;
  if (!("serviceWorker" in navigator)) return;

  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    let cleaned = regs.length > 0;
    await Promise.all(regs.map((r) => r.unregister()));

    if ("caches" in window) {
      const keys = await caches.keys();
      if (keys.length) cleaned = true;
      await Promise.all(keys.map((k) => caches.delete(k)));
    }

    // Sonsuz yenileme olmasın: oturum başına en fazla bir kez
    if (cleaned && !sessionStorage.getItem("dev-sw-cleared")) {
      sessionStorage.setItem("dev-sw-cleared", "1");
      window.location.reload();
    }
  } catch {
    /* sessizce geç */
  }
});
