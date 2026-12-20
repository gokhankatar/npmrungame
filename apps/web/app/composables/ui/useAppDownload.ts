import { desktopApp } from "~/utils/desktop/desktopApp";

/** Windows uygulamasının yayın durumu ve indirmesi (anasayfa düğmesi, /indir) */
export function useAppDownload() {
  const latest = useState<string | null>("app-latest", () => null);
  /** 1.0'dan önceki sürümler yalnızca eşitleme aracıydı, uygulama olarak verilmez */
  const released = computed(() => Number(latest.value?.split(".")[0] || 0) >= 1);
  const started = useState("app-download-started", () => false);

  async function load() {
    if (latest.value) return;
    latest.value = (await $fetch<{ version: string | null }>("/api/connector/latest").catch(() => null))?.version ?? null;
  }
  /** Dosya olarak iner, sayfa değişmez */
  function start() {
    started.value = true;
    window.location.href = "/api/connector/download";
  }
  return { latest, released, started, load, start };
}

/** Windows'ta, uygulamanın dışında mıyız (tarayıcı ya da eski kısayol)? Yalnızca tarayıcıda anlamlı */
export const isWindowsBrowser = () => import.meta.client && /Windows NT/.test(navigator.userAgent) && !desktopApp();
