/**
 * Tarayıcıdaki oturum. Uzun ömürlü anahtar HttpOnly çerezdedir, buradan görünmez; sayfa 10 dakikalık jetonla çalışır
 * ve süresi dolmadan yenisini ister. Sunucu tarafı: server/api/auth.
 */
import type { SessionGrant, SessionUser } from "../../../../packages/shared/src/session";
import type { Admin_User } from "~/composables/core/interfaces";
import { dropLegacySession, legacyIdToken } from "./legacySession";

export type AuthUser = SessionUser & { getIdToken: () => Promise<string> };
/** Yönetim başlığında gösterilen giriş bilgisi */
export const adminInfo = (u: AuthUser): Admin_User => {
  const at = new Date(u.createdAtMs), last = new Date(u.lastLoginAtMs ?? Date.now());
  return { createdAt: String(+at), creationTime: at.toUTCString(), lastLoginAt: String(+last), lastSignInTime: last.toUTCString() };
};
type Listener = (user: AuthUser | null) => unknown;

/** Şifre doğru ama cihaz tanınmadı: kod `email` adresine gitti, giriş `ticket` ile biter */
export type LoginVerify = { ticket: string; email: string };

export class AuthError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
const codeOf = (e: any) => String(e?.data?.statusMessage || e?.statusMessage || "") || "network";
const statusOf = (e: any) => Number(e?.statusCode || e?.response?.status) || 0;

/** Jeton bitmeden bu kadar önce yenilenir */
const EARLY_MS = 60_000;

export class AuthClient {
  currentUser: AuthUser | null = null;
  private access = "";
  private until = 0;
  private known = false;
  private busy: Promise<void> | null = null;
  private readonly listeners = new Set<Listener>();
  /** Aynı tarayıcının öteki sekmeleri: girişi ve çıkışı birlikte görürler */
  private readonly tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("npmrungame-auth");

  /** Uygulama açılırken bir kez. Sunucuya ulaşılamazsa bırakmaz, aralıkla yeniden dener */
  async start(): Promise<void> {
    if (this.tabs) this.tabs.onmessage = () => void this.refresh().catch(() => {});
    for (let i = 0; !this.known; i++) {
      try {
        await this.open();
      } catch {
        await new Promise((r) => setTimeout(r, Math.min(15_000, 1_000 * 2 ** i)));
      }
    }
  }

  private async open() {
    if (document.cookie.includes("nrg_in=1")) await this.refresh();
    if (this.currentUser || this.known) return;
    // Eski sistemde (Firebase) açık kalmış oturum: üye yeniden giriş yapmadan bizimkine geçer
    const idToken = await legacyIdToken();
    if (!idToken) return this.apply(null);
    try {
      this.apply(await this.post<SessionGrant>("legacy", { idToken }));
    } catch (e) {
      if (statusOf(e) < 400 || statusOf(e) >= 500 || statusOf(e) === 429) throw e;
      this.apply(null);
    }
    await dropLegacySession();
  }

  private post<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
    return $fetch(`/api/auth/${path}`, { method: "POST", body, timeout: 20_000, retry: 0 }) as Promise<T>;
  }

  /** Yeni jeton ister; oturum kapanmışsa çıkış yapılmış sayılır */
  refresh(): Promise<void> {
    this.busy ??= this.post<SessionGrant | null>("session")
      .then((g) => this.apply(g || null))
      .finally(() => (this.busy = null));
    return this.busy;
  }

  private apply(g: SessionGrant | null) {
    const before = this.currentUser?.uid ?? null, first = !this.known;
    this.known = true;
    if (g) {
      // Bilgisayarın saati yanlış olabilir: süre, jetonun kendi ömründen hesaplanır
      const p = JSON.parse(atob(g.accessToken.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")));
      this.access = g.accessToken;
      this.until = Date.now() + (p.exp - p.iat) * 1000 - EARLY_MS;
      this.currentUser = { ...g.user, getIdToken: () => this.token() };
    } else {
      this.access = "";
      this.currentUser = null;
    }
    if (first || before !== (this.currentUser?.uid ?? null)) for (const fn of [...this.listeners]) this.tell(fn);
  }
  private tell(fn: Listener) {
    Promise.resolve(fn(this.currentUser)).catch((e) => console.error("[auth]", e));
  }

  private async token(): Promise<string> {
    if (Date.now() >= this.until) await this.refresh();
    if (!this.access) throw new AuthError("unauthorized");
    return this.access;
  }
  /** Giriş yapılmamışsa null */
  idToken = async (): Promise<string | null> => (this.currentUser ? this.token().catch((e) => (e instanceof AuthError ? null : Promise.reject(e))) : null);

  /** Oturum belli olunca ve her değiştiğinde çağrılır. Dönen fonksiyon bırakır */
  onAuthStateChanged(fn: Listener): () => void {
    this.listeners.add(fn);
    if (this.known) queueMicrotask(() => this.listeners.has(fn) && this.tell(fn));
    return () => void this.listeners.delete(fn);
  }
  authStateReady(): Promise<void> {
    return new Promise((ok) => {
      const off = this.onAuthStateChanged(() => {
        ok();
        queueMicrotask(() => off());
      });
    });
  }

  private async enter(path: string, body: Record<string, unknown>): Promise<AuthUser> {
    try {
      this.apply(await this.post<SessionGrant>(path, body));
    } catch (e) {
      throw new AuthError(codeOf(e));
    }
    this.tabs?.postMessage("changed");
    return this.currentUser!;
  }
  /** Tanınmayan cihaz ya da yeni ülke: oturum açılmaz, kod adımı döner (verifyLogin ile biter) */
  async login(email: string, password: string): Promise<AuthUser | LoginVerify> {
    let r: SessionGrant | { verify: LoginVerify };
    try {
      r = await this.post<SessionGrant | { verify: LoginVerify }>("login", { email, password });
    } catch (e) {
      throw new AuthError(codeOf(e));
    }
    if ("verify" in r) return r.verify;
    this.apply(r);
    this.tabs?.postMessage("changed");
    return this.currentUser!;
  }
  verifyLogin = (ticket: string, code: string) => this.enter("login/verify", { ticket, code });
  register = (b: { email: string; password: string; ticket: string; username: string }) => this.enter("register", b);
  finishDesktop = (code: string, verifier: string) => this.enter("desktop/finish", { code, verifier });

  async signOut(): Promise<void> {
    await this.post("logout").catch((e) => {
      if (!statusOf(e)) throw new AuthError("network");
    });
    this.apply(null);
    this.tabs?.postMessage("changed");
  }

  /** Cevabı oturum olmayan istekler (kod, sıfırlama…) */
  async ask<T = { ok: boolean }>(path: string, body: Record<string, unknown>): Promise<T> {
    try {
      return await this.post<T>(path, body);
    } catch (e) {
      throw new AuthError(codeOf(e));
    }
  }
  async authed<T = { ok: boolean }>(method: "GET" | "POST" | "DELETE", path: string, body?: Record<string, unknown>): Promise<T> {
    const t = await this.token();
    try {
      return (await $fetch(`/api/auth/${path}`, { method, body, headers: { Authorization: `Bearer ${t}` }, timeout: 20_000, retry: 0 })) as T;
    } catch (e) {
      throw new AuthError(codeOf(e));
    }
  }
}
