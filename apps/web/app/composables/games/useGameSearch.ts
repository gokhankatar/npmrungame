import { resolveGameCardImage } from "~/composables/data/handleData";

export type GameHit = { id: number; name: string; cover: string; year: string };

/** Yazdıkça IGDB'de oyun arar (350 ms bekler, yalnızca son aramanın cevabı yazılır) */
export function useGameSearch(limit = 8) {
  const query = ref("");
  const hits = ref<GameHit[]>([]);
  const searching = ref(false);
  const searchFailed = ref(false);
  const searched = ref("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seq = 0;
  watch(query, (v) => {
    clearTimeout(timer);
    const my = ++seq;
    const q = v.trim();
    searchFailed.value = false;
    if (q.length < 2) {
      hits.value = [];
      searched.value = "";
      searching.value = false;
      return;
    }
    searching.value = true;
    timer = setTimeout(async () => {
      let found: GameHit[] = [];
      let failed = false;
      try {
        const res = await $fetch<{ results?: any[]; source?: string }>("/api/search-games", { query: { search: q, page: 1 } });
        // Yedek kaynağın kimlikleri IGDB değil: onlarla analiz yapılamaz
        if (res?.source === "rawg") failed = true;
        else
          found = (res?.results || [])
            .filter((g) => Number(g?.id) > 0 && g?.name)
            .slice(0, limit)
            .map((g) => ({ id: Number(g.id), name: g.name, cover: resolveGameCardImage(g), year: String(g.released || "").slice(0, 4) }));
      } catch {
        failed = true;
      }
      if (my !== seq) return;
      hits.value = found;
      searchFailed.value = failed;
      searched.value = q;
      searching.value = false;
    }, 350);
  });
  onUnmounted(() => clearTimeout(timer));
  return { query, hits, searching, searchFailed, searched };
}
