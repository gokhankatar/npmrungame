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
};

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
