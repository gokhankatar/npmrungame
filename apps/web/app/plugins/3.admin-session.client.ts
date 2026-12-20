import store from "~/store/store";
import { adminInfo } from "~/data/session";

export default defineNuxtPlugin(() => {
  if (!import.meta.client) return;

  const init = () => {
    const nuxtApp = useNuxtApp();
    const $auth = nuxtApp.$auth;

    if (!$auth) {
      setTimeout(init, 50);
      return;
    }

    const _store = store();
    const { load } = useAdminRememberMe();

    $auth.onAuthStateChanged((user) => {
      const saved = load();

      if (user && saved?.enabled && user.email === saved.email) {
        _store.login();
        _store.setAdminUserInfo(adminInfo(user));
        return;
      }

      if (!user && _store.isAdmin) {
        _store.logOut();
      }
    });
  };

  init();
});
