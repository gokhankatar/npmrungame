import { desktopApp, type DesktopGame } from "~/utils/desktop/desktopApp";

export type TranslateGame = {
  slug: string;
  name: string;
  version: number;
  opened: boolean;
  minutes: number;
  request: "pending" | "approved" | "rejected" | null;
  /** Uygulamasız kullananlar için indirilebilir yama */
  patch: { fileName: string; size: number } | null;
};
/** tokens: seviyesi zaten yetende null */
export type TranslateMe = { level: number; xp: number; tokens: number | null; allowed: boolean };
type Pack = { slug: string; name: string; processes: string[]; version: number; lines: { key: string; en: string; tr: string }[] };

let running: Promise<void> | null = null;

/** Oyun çevirisi: üyenin oyunları ve masaüstü uygulamasındaki paketler */
export function useGameTranslation() {
  const { authGet, quizFetch } = useQuiz();
  const bridge = desktopApp()?.translate;
  const games = useState<Record<string, TranslateGame>>("translate-games", () => ({}));
  const me = useState<TranslateMe | null>("translate-me", () => null);
  const allowed = computed(() => !!me.value?.allowed);
  /** Uygulamada kurulu paketler; tarayıcıda boş */
  const installed = useState<Record<string, DesktopGame>>("translate-installed", () => ({}));

  async function readInstalled() {
    if (bridge) installed.value = Object.fromEntries((await bridge.list()).map((g) => [g.slug, g]));
  }

  async function run() {
    const r = await authGet<{ games: TranslateGame[]; me: TranslateMe }>("/api/translate/games");
    games.value = Object.fromEntries(r.games.map((g) => [g.slug, g]));
    me.value = r.me;
    if (!bridge) return;
    await readInstalled();
    for (const g of r.games) {
      if (!g.opened || installed.value[g.slug]?.version === g.version) continue;
      // Paket inemezse eskisi çalışmaya devam eder, sonraki eşitlemede yeniden denenir
      const pack = await authGet<Pack>(`/api/translate/${g.slug}/pack`).catch(() => null);
      if (pack) await bridge.install(pack);
    }
    await readInstalled();
  }

  /** Oyunların durumunu alır; uygulamadaysa açık oyunların paketini indirir / günceller */
  const sync = () => (running ??= run().finally(() => (running = null)));
  const open = (slug: string) => quizFetch(`/api/translate/${slug}/open`, {});
  const request = (slug: string) => quizFetch<{ request: string }>(`/api/translate/${slug}/request`, {});
  /** Yamayı indirir; oyun üyeye henüz açılmadıysa önce açar */
  async function downloadPatch(g: TranslateGame) {
    if (!g.opened) await open(g.slug);
    const url = URL.createObjectURL(await quizFetch<Blob>(`/api/translate/${g.slug}/patch`));
    Object.assign(document.createElement("a"), { href: url, download: g.patch!.fileName }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    await sync();
  }
  const sendUsage = (slug: string, minutes: number) => quizFetch(`/api/translate/${slug}/usage`, { minutes });

  return { bridge, games, me, allowed, installed, sync, readInstalled, open, request, downloadPatch, sendUsage };
}
