import type { FriendHoursRow } from "~/utils/social/friendStatus";
import { listItemKey } from "~/utils/games/autoListId";

/** Listedeki oyunları hangi arkadaş kaç saat oynamış. Okunamazsa hiçbir şey gösterilmez. */
export function useFriendHours() {
  const { quizFetch: authFetch } = useQuiz();
  const { waitForAuth } = useAuthReady();
  const rows = ref<Record<string, FriendHoursRow[]>>({});
  let seq = 0;
  async function load(items: any[]) {
    const my = ++seq;
    const list = items
      .map((i) => {
        const key = listItemKey(i);
        return { key, id: /^\d+$/.test(key) ? Number(key) : 0, appId: Number(i?.steamAppId) || Number(key.match(/^steam_(\d+)$/)?.[1] || 0), name: String(i?.name || "") };
      })
      .filter((i) => i.key)
      .slice(0, 60);
    if (!list.length || !(await waitForAuth())) return;
    const ask = () => authFetch<{ rows: Record<string, FriendHoursRow[]> }>("/api/friends/hours", { items: list }).catch(() => null);
    let r = await ask();
    if (!r) {
      // Anlık kopma kutuyu büsbütün gizlemesin: bir kez daha denenir
      await new Promise((done) => setTimeout(done, 3000));
      if (my !== seq) return;
      r = await ask();
    }
    if (my === seq && r) rows.value = r.rows;
  }
  return { rows, load, of: (i: any) => rows.value[listItemKey(i)] || [] };
}
