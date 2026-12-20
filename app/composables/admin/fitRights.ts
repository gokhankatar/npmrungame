import type { FitAdminRow } from "~/utils/play-fit/playFit";

/** Yönetim: oyuncuların "Ne oynasam" analiz hakları (sunucu yalnızca kanal sahibine izin verir) */
export function useFitRights() {
  const { $auth } = useNuxtApp() as any;
  const { waitForAuth } = useAuthReady();
  async function headers() {
    await waitForAuth();
    return { Authorization: `Bearer ${(await $auth?.currentUser?.getIdToken?.()) || ""}` };
  }
  const load = async (uid?: string) =>
    (
      await $fetch<{ rows: Record<string, FitAdminRow> }>("/api/play-fit/admin", {
        query: uid ? { uid } : {},
        headers: await headers(),
        retry: 0,
      })
    ).rows;
  const setBonus = async (uid: string, bonus: number, was: number) =>
    (await $fetch("/api/play-fit/admin", {
      method: "POST",
      body: { uid, bonus, was },
      headers: await headers(),
      retry: 0,
    })) as FitAdminRow;
  return { load, setBonus };
}
