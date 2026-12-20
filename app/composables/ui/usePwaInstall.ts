/**
 * Kalıcı "Uygulamayı yükle" butonu için PWA yükleme durumu.
 * `beforeinstallprompt` sayfa açılırken bir kez ateşlenir; olayı burada saklıyoruz ki
 * alttaki çubuk kapatılsa bile buton hâlâ yükleme penceresini açabilsin.
 */
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const deferred = shallowRef<InstallEvent | null>(null);
const installed = ref(false);
let listening = false;

function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
    (navigator as any).standalone === true
  );
}

export function initPwaInstall() {
  if (listening || typeof window === "undefined") return;
  listening = true;
  installed.value = detectStandalone();

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred.value = e as InstallEvent;
  });
  window.addEventListener("appinstalled", () => {
    installed.value = true;
    deferred.value = null;
  });
  window
    .matchMedia?.("(display-mode: standalone)")
    .addEventListener?.("change", (e) => {
      if (e.matches) installed.value = true;
    });
}

export function usePwaInstall() {
  const ua = import.meta.client ? navigator.userAgent : "";
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (import.meta.client &&
      navigator.platform === "MacIntel" &&
      navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isFirefox = /Firefox\//.test(ua);
  const isSafariDesktop =
    !isIos && /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua);

  const canPrompt = computed(() => !!deferred.value);

  /** Yükleme penceresini açar. Pencere açılamıyorsa false döner (yardım göster). */
  async function install(): Promise<"accepted" | "dismissed" | "unavailable"> {
    const ev = deferred.value;
    if (!ev) return "unavailable";
    deferred.value = null;
    try {
      await ev.prompt();
      const choice = await ev.userChoice;
      if (choice.outcome === "accepted") installed.value = true;
      return choice.outcome;
    } catch {
      return "unavailable";
    }
  }

  return {
    installed,
    canPrompt,
    isIos,
    isAndroid,
    isFirefox,
    isSafariDesktop,
    install,
  };
}
