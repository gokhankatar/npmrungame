/** Giriş/kayıt sonrası dönülecek panel sayfası (?next=). Yalnızca /dashboard altı kabul edilir → dış siteye yönlendirilemez. */
export function authNext(next: unknown): string {
  const path = String(Array.isArray(next) ? next[0] : next || "");
  return /^\/dashboard(\/[\w-]+)*(\?(mod=oner|tab=(platforms|settings)))?$/.test(path) ? path : "/dashboard";
}

/** next'i kaybetmeden giriş ↔ kayıt geçişi */
export function withAuthNext(page: "/auth/login" | "/auth/register", next: unknown): string {
  const path = authNext(next);
  return path === "/dashboard" ? page : `${page}?next=${path}`;
}
