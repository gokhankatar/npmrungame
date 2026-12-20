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
};

export const desktopApp = (): DesktopApp | undefined =>
  import.meta.client ? (window as unknown as { npmrungameDesktop?: DesktopApp }).npmrungameDesktop : undefined;
