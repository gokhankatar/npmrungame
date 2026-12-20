/** Ad → IGDB seçimi (saf, test edilebilir) */
import { normName } from "~/utils/games/completion";

/** IGDB game_type: 0 ana oyun · 8 remake · 9 remaster · 10 genişletilmiş · 11 port */
const TYPE_RANK: Record<number, number> = { 0: 0, 9: 1, 8: 1, 10: 2, 11: 3 };
export type NameHit = {
  id: number;
  name?: string;
  game_type?: number;
  total_rating_count?: number;
  alternative_names?: { name?: string }[];
};

/** Aday listesinden YALNIZCA birebir ad eşleşmesi (ana oyun > remake/remaster > port; eşitse en çok oy) */
export function pickByName(rows: NameHit[], wanted: string): number {
  const key = normName(wanted);
  if (!key) return 0;
  const exact = rows.filter((r) => normName(r.name || "") === key);
  const pool = exact.length
    ? exact
    : rows.filter((r) => (r.alternative_names || []).some((a) => normName(a?.name || "") === key));
  const usable = pool.filter((r) => r.game_type == null || r.game_type in TYPE_RANK);
  if (!usable.length) return 0;
  usable.sort(
    (a, b) =>
      (TYPE_RANK[a.game_type ?? 0] ?? 9) - (TYPE_RANK[b.game_type ?? 0] ?? 9) ||
      (Number(b.total_rating_count) || 0) - (Number(a.total_rating_count) || 0)
  );
  return usable[0]!.id;
}
