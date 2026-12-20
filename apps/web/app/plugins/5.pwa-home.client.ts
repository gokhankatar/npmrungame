/**
 * Yüklü uygulama "/" ile açıldı ama giriş ipucu henüz yoktu (bu özellikten önce
 * giriş yapmış kullanıcının ilk açılışı) → oturum belli olunca panele geç.
 */
export default defineNuxtPlugin((nuxtApp) => {
  if (!(window as { __pwaHome?: boolean }).__pwaHome) return;

  nuxtApp.hook("app:mounted", async () => {
    const router = useRouter();
    const uid = await useAuthReady().waitForAuth();
    if (uid && router.currentRoute.value.path === "/") {
      await router.replace("/dashboard");
    }
  });
});
