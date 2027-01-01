import type { Locale } from "~/utils/site/i18nMessages";
import { pickLang } from "~/utils/site/ogImages";

/** Dil çerezde durur (çerez yoksa linkteki ?lang=en); sunucu da doğru dilde çizer (önce Türkçe görünüp değişmez) */
export default defineNuxtPlugin({
  name: "locale",
  enforce: "pre",
  async setup() {
    const cookie = useCookie("npmrungame-locale", { readonly: true });
    const locale = useState<Locale>(LOCALE_STATE, () => pickLang(cookie.value, useRequestURL().searchParams.get("lang")));
    if (locale.value === "en") await loadEnglish();
  },
});
