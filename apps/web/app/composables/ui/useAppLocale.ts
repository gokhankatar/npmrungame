import type { Locale } from "~/utils/site/i18nMessages";
import { messages } from "~/utils/site/i18nMessages";

const LOCALE_KEY = "npmrungame-locale";

function resolveLocale(value: unknown): Locale {
  return value === "en" || value === "tr" ? value : "tr";
}

export function useAppLocale() {
  const locale = useState<Locale>(LOCALE_STATE, () => "tr");

  /** `t` adı bazı tooling ile çakışabiliyor — template'te `tx` kullan */
  function tx(key: string): string {
    const loc = resolveLocale(locale.value);
    return messages[loc][key] ?? messages.tr[key] ?? key;
  }

  async function setLocale(next: Locale) {
    if (next === "en") await loadEnglish();
    locale.value = resolveLocale(next);
    if (import.meta.client) {
      document.cookie = `${LOCALE_KEY}=${locale.value};path=/;max-age=31536000;samesite=lax`;
      localStorage.setItem(LOCALE_KEY, locale.value);
      document.documentElement.lang = locale.value;
    }
  }

  function initLocale() {
    if (!import.meta.client) return;
    const stored = localStorage.getItem(LOCALE_KEY);
    if (stored === "tr" || stored === "en") {
      void setLocale(stored);
    } else if (new URLSearchParams(location.search).has("lang")) {
      // Dil linkten geldi: sayfa yenilenince de aynı kalsın
      void setLocale(locale.value);
    } else {
      document.documentElement.lang = resolveLocale(locale.value);
    }
  }

  return { locale, setLocale, initLocale, tx };
}
