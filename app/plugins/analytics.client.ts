import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { useCookieConsent } from "~/composables/ui/useCookieConsent";

/**
 * GA4 izleme (sadece production, sadece kullanıcı izin verdiyse).
 * - İzin yoksa GA script'i hiç yüklenmez
 * - Owner ziyaretleri sayılmaz
 * - SPA sayfa görüntülemeleri (page:finish)
 * - Tıklamalar: /basla, /auth/login, /auth/register otomatik;
 *   diğerleri için `data-track="isim"` → GA'da `click_isim`
 * - user_type özelliği: guest | member
 */
export default defineNuxtPlugin((nuxtApp) => {
  const id = String(useRuntimeConfig().public.gaMeasurementId || "").trim();
  if (!id || import.meta.dev) return;

  const w = window as any;
  const router = useRouter();
  const pinia = store();
  const consent = useCookieConsent();
  consent.load();

  const disableKey = `ga-disable-${id}`;

  function isOwnerNow() {
    return isChannelOwner(pinia.user?.uid);
  }

  /** İzin yok veya owner ise GA tamamen susar */
  function syncDisabled() {
    w[disableKey] = consent.choice.value !== "granted" || isOwnerNow();
  }

  let started = false;
  let lastPath = "";

  function gtag(..._args: unknown[]) {
    w.dataLayer = w.dataLayer || [];
    // gtag.js "arguments" nesnesi bekler
    // eslint-disable-next-line prefer-rest-params
    w.dataLayer.push(arguments);
  }

  function userType() {
    return pinia.user?.uid ? "member" : "guest";
  }

  function sendPageView() {
    if (!started || w[disableKey]) return;
    const path = router.currentRoute.value.path;
    if (/^\/(admin|admin-login)(\/|$)/.test(path) || path === lastPath) return;
    lastPath = path;
    gtag("set", "user_properties", { user_type: userType() });
    gtag("event", "page_view", {
      page_path: path,
      page_location: window.location.href,
      page_title: document.title,
    });
  }

  function slug(raw: string) {
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 30);
  }

  function onClick(ev: Event) {
    if (!started || w[disableKey]) return;
    const el = (ev.target as HTMLElement | null)?.closest?.(
      "[data-track], a[href]"
    ) as HTMLElement | null;
    if (!el) return;
    let name = el.getAttribute("data-track") || "";
    if (!name && el instanceof HTMLAnchorElement) {
      const p = el.getAttribute("href") || "";
      if (p === "/basla") name = "basla";
      else if (p.startsWith("/auth/login")) name = "login";
      else if (p.startsWith("/auth/register")) name = "register";
    }
    name = slug(name);
    if (!name) return;
    gtag("event", `click_${name}`, {
      page_path: window.location.pathname,
      user_type: userType(),
    });
  }

  function start() {
    if (started) {
      sendPageView();
      return;
    }
    started = true;
    w.dataLayer = w.dataLayer || [];
    w.gtag = gtag;

    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.appendChild(s);

    gtag("js", new Date());
    gtag("config", id, { send_page_view: false });
    document.addEventListener("click", onClick, {
      capture: true,
      passive: true,
    });
    sendPageView();
  }

  const { waitForAuth } = useAuthReady();

  function sync() {
    syncDisabled();
    if (consent.choice.value !== "granted") return;
    // Owner mu değil mi anlamak için auth çözülene kadar bekle (ilk ziyaret sayılmasın)
    void waitForAuth(4000).then(() => {
      syncDisabled();
      if (!w[disableKey]) start();
    });
  }

  sync();
  watch(consent.choice, sync);
  // Auth sonradan çözülür: owner girince susar, çıkınca tekrar sayar
  watch(() => pinia.user?.uid, () => {
    syncDisabled();
    if (consent.choice.value === "granted" && !w[disableKey]) start();
  });

  nuxtApp.hook("page:finish", () => {
    sendPageView();
  });
});
