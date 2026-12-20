import type { BadgeBoard } from "~/utils/badges/badges";
import { sharedFetch } from "~/utils/common/sharedFetch";

/** Rozet tablosu (kim hangi kademede, nadirlik) — modül düzeyinde paylaşılır */
const board = ref<BadgeBoard | null>(null);
const loading = ref(false);

export function useBadgeBoard() {
  async function load(force = false) {
    if (loading.value) return;
    loading.value = true;
    try {
      board.value = await sharedFetch<BadgeBoard>("/api/badges/board", {}, { ttlMs: 120_000, force });
    } catch {
      /* tablo yoksa nadirlik / sahipler gösterilmez */
    } finally {
      loading.value = false;
    }
  }
  return { board, loading, load };
}
