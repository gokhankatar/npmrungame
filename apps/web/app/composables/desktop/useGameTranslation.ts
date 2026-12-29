import { desktopApp, type DesktopGame } from "~/utils/desktop/desktopApp";

export type TranslateGame = {
  slug: string;
  name: string;
  version: number;
  opened: boolean;
  minutes: number;
  request: "pending" | "approved" | "rejected" | null;
};
type Pack = { slug: string; name: string; processes: string[]; version: number; lines: { key: string; en: string; tr: string }[] };

let running: Promise<void> | null = null;

/** Oyun çevirisi: üyenin oyunları ve masaüstü uygulamasındaki paketler */
export function useGameTranslation() {
  const { authGet, quizFetch } = useQuiz();
  const bridge = desktopApp()?.translate;
  const games = useState<Record<string, TranslateGame>>("translate-games", () => ({}));
  const allowed = useState("translate-allowed", () => false);
  /** Uygulamada kurulu paketler; tarayıcıda boş */
  const installed = useState<Record<string, DesktopGame>>("translate-installed", () => ({}));

  async function readInstalled() {
    if (bridge) installed.value = Object.fromEntries((await bridge.list()).map((g) => [g.slug, g]));
  }

  async function run() {
    const r = await authGet<{ games: TranslateGame[]; me: { allowed: boolean } }>("/api/translate/games");
    games.value = Object.fromEntries(r.games.map((g) => [g.slug, g]));
    allowed.value = r.me.allowed;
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
  const sendUsage = (slug: string, minutes: number) => quizFetch(`/api/translate/${slug}/usage`, { minutes });

  return { bridge, games, allowed, installed, sync, readInstalled, open, request, sendUsage };
}
