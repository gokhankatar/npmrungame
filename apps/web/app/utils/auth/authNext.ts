/** Giriş/kayıt sonrası dönülecek sayfa (?next=). Yalnızca /dashboard altı ve masaüstü uygulamasının girişi kabul edilir → dış siteye yönlendirilemez. */
export function authNext(next: unknown): string {
  const path = String(Array.isArray(next) ? next[0] : next || "");
  if (/^\/uygulama-giris\?c=[\w-]{43}$/.test(path)) return path;
  return /^\/dashboard(\/[\w-]+)*(\?(mod=oner|tab=(platforms|settings)))?$/.test(path) ? path : "/dashboard";
}

/** next'i kaybetmeden giriş ↔ kayıt geçişi */
export function withAuthNext(page: "/auth/login" | "/auth/register", next: unknown): string {
  const path = authNext(next);
  return path === "/dashboard" ? page : `${page}?next=${path}`;
}
