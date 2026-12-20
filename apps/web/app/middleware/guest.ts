import { authNext } from "~/utils/auth/authNext";

/**
 * Auth sayfaları — zaten girişliyse panele (veya ?next= sayfasına) at.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;

  const { waitForAuth } = useAuthReady();
  const uid = await waitForAuth();

  if (uid) {
    return navigateTo(authNext(to.query.next));
  }
});
