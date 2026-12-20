import { desktopApp } from "~/utils/desktop/desktopApp";

export type AnalyticsConsent = "granted" | "denied";

const STORAGE_KEY = "npm_analytics_consent";

/**
 * Analitik (Google Analytics) çerez izni.
 * null = henüz seçilmedi → banner gösterilir, GA yüklenmez.
 * Masaüstü uygulamasında GA hiç çalışmaz, o yüzden banner da çıkmaz.
 */
export function useCookieConsent() {
  const choice = useState<AnalyticsConsent | null>(
    "analytics-consent",
    () => null
  );
  /** localStorage okundu mu (banner SSR/hydration titremesin) */
  const ready = useState("analytics-consent-ready", () => false);
  /** Kullanıcı tercihini değiştirmek için banner'ı yeniden aç */
  const reopened = useState("analytics-consent-reopened", () => false);

  function load() {
    if (!import.meta.client || ready.value) return;
    if (desktopApp()) {
      choice.value = "denied";
      ready.value = true;
      return;
    }
    try {
      const v = localStorage.getItem(STORAGE_KEY);
      choice.value = v === "granted" || v === "denied" ? v : null;
    } catch {
      choice.value = null;
    }
    ready.value = true;
  }

  function save(v: AnalyticsConsent) {
    choice.value = v;
    reopened.value = false;
    try {
      localStorage.setItem(STORAGE_KEY, v);
    } catch {
      /* gizli mod vb. */
    }
  }

  const showBanner = computed(
    () => !desktopApp() && ready.value && (choice.value === null || reopened.value)
  );

  return {
    choice,
    ready,
    showBanner,
    load,
    accept: () => save("granted"),
    decline: () => save("denied"),
    reopen: () => {
      reopened.value = true;
    },
  };
}
