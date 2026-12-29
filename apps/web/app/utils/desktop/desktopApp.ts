/**
 * Masaüstü uygulamasının (apps/desktop) site penceresine açtığı köprü. Tarayıcıda undefined.
 * Yeni bir özellik eklerken eski uygulama sürümlerinde bulunmayabileceğini hesaba kat.
 */
export type DesktopApp = {
  version: string;
  psnLogin: () => Promise<string | null>;
  browserLogin: (challenge: string) => Promise<boolean>;
  onLoginCode: (cb: (code: string) => void) => () => void;
  notify: (n: { title: string; body: string; path?: string }) => void;
  onOpenPath: (cb: (path: string) => void) => () => void;
  setUnread: (n: number) => void;
  openSync: () => void;
  /** 1.0.2+: Epic'i tek adımda bağlar; adımlar onEpicStep ile gelir */
  epicConnect?: (code: string) => Promise<boolean>;
  onEpicStep?: (cb: (s: EpicStep) => void) => () => void;
  /** 1.1.0+: Türkçe çeviri */
  translate?: {
    list: () => Promise<DesktopGame[]>;
    install: (pack: unknown) => Promise<boolean>;
    setOn: (slug: string, on: boolean) => Promise<boolean>;
    openLanguageSettings: () => void;
    onState: (cb: () => void) => () => void;
    onUsage: (cb: (u: { slug: string; minutes: number }) => void) => () => void;
  };
};

/** problem: "ocr_language" okuma dili yok, çeviri çalışmaz · "ocr_weak" İngilizce okuma dili yok, daha çok yazı kaçar */
export type DesktopGame = { slug: string; version: number; on: boolean; running: boolean; problem: "" | "ocr_language" | "ocr_weak" };

export type EpicStepName = "pair" | "login" | "verify" | "sync" | "done" | "error";
export type EpicStep = {
  step: EpicStepName;
  /** Hata hangi adımda oldu */
  at?: Exclude<EpicStepName, "done" | "error">;
  error?: string;
  count?: number;
  progress?: { phase: string; done?: number; total?: number } | null;
};

export const desktopApp = (): DesktopApp | undefined =>
  import.meta.client ? (window as unknown as { npmrungameDesktop?: DesktopApp }).npmrungameDesktop : undefined;
