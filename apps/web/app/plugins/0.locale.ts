import type { Locale } from "~/utils/site/i18nMessages";

/** Dil çerezde durur; sunucu da doğru dilde çizer (önce Türkçe görünüp değişmez) */
export default defineNuxtPlugin({
  name: "locale",
  enforce: "pre",
  async setup() {
    const cookie = useCookie("npmrungame-locale", { readonly: true });
    const locale = useState<Locale>(LOCALE_STATE, () => (cookie.value === "en" ? "en" : "tr"));
    if (locale.value === "en") await loadEnglish();
  },
});
