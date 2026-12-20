/**
 * Panel koruması:
 * - `/dashboard/**` giriş gerektirir
 * - `/` herkese açık (girişli kullanıcı da anasayfayı görebilir)
 * - auth sayfaları guest middleware ile yönetilir
 */
const AUTH_ONLY_PREFIXES = ["/dashboard"];

export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;

  const needsAuth = AUTH_ONLY_PREFIXES.some(
    (p) => to.path === p || to.path.startsWith(`${p}/`)
  );

  if (!needsAuth) return;

  const { waitForAuth } = useAuthReady();
  const uid = await waitForAuth();
  if (!uid) {
    return navigateTo("/auth/login");
  }
});
