/** Oyun listeleri (sunucu) → api. Tarayıcı tarafı: app/utils/games/listStore.ts */
import type { UserGameListKey } from "~/utils/games/channelOwnerGames";
import { apiFetch } from "../../integrations/api/apiClient";
import { docCommit, type WriteOp } from "../../infra/docStore";

type Row = { id: string; data: Record<string, any> };

export async function readGameList(uid: string, key: UserGameListKey): Promise<Row[]> {
  const r = await apiFetch<Record<string, { itemId: string; createdAtMs: number | null; game: Record<string, any> }[]>>(
    `/internal/lists/${encodeURIComponent(uid)}?lists=${key}`
  );
  return (r[key] || []).map((i) => ({ id: i.itemId, data: { ...i.game, ...(i.createdAtMs != null ? { createdAt: new Date(i.createdAtMs) } : {}) } }));
}

export async function countGameLists(uid: string, keys: UserGameListKey[]): Promise<number[]> {
  const r = await apiFetch<Record<UserGameListKey, number>>(`/users/${encodeURIComponent(uid)}/lists/counts`);
  return keys.map((k) => r[k] || 0);
}

/** "Yoksa yaz": aynı kimlik varsa (başka yazıcı önce davrandı) false. extra: yalnızca eklendiyse yazılır */
/** at: eklenme anı (ms), geçmişe dönük ekleme için; yoksa şimdi */
export async function createListItem(uid: string, key: UserGameListKey, id: string, data: Record<string, unknown>, extra: WriteOp[] = [], at?: number): Promise<boolean> {
  try {
    const { added } = await apiFetch<{ added: boolean }>(`/internal/lists/${encodeURIComponent(uid)}/${key}`, { method: "POST", body: { itemId: id, game: data, ...(at ? { at: Math.round(at) } : {}) } });
    if (added && extra.length) await docCommit(extra).catch((e) => console.error("[lists] activity failed:", String(e?.message || e).slice(0, 120)));
    return added;
  } catch {
    return false;
  }
}
