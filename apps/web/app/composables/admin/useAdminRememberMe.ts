const STORAGE_KEY = "npmrungame_admin_remember";

export type AdminRememberData = { enabled: boolean; email: string };

/** Yönetim sayfası kendiliğinden açılsın mı. Yalnızca e-posta tutulur; şifre tarayıcıya yazılmaz */
export function useAdminRememberMe() {
  const save = (email: string) => {
    if (!import.meta.client) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ enabled: true, email } satisfies AdminRememberData));
  };

  const load = (): AdminRememberData | null => {
    if (!import.meta.client) return null;
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null") as (AdminRememberData & { password?: string }) | null;
      if (!data?.enabled || !data.email) return null;
      // Eski sürüm şifreyi de yazıyordu: görülür görülmez silinir
      if (data.password !== undefined) save(data.email);
      return { enabled: true, email: data.email };
    } catch {
      return null;
    }
  };

  const clear = () => {
    if (!import.meta.client) return;
    localStorage.removeItem(STORAGE_KEY);
  };

  return { save, load, clear };
}
