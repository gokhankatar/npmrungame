/** Oyun listeleri (sunucu): eski sistem Firestore, yeni sistem api. Seçim listStore.ts ile aynı ayardan */
import { userGamesPath, type UserGameListKey } from "~/utils/games/channelOwnerGames";
import { apiFetch } from "../../integrations/api/apiClient";
import { adminConfig, type AdminConfig, fsCommit, fsCount, fsList, type WriteOp } from "../../infra/firestoreAdmin";

type Row = { id: string; data: Record<string, any> };
const mode = () => String(process.env.NUXT_PUBLIC_LISTS_BACKEND || "firestore");
const path = (uid: string, key: UserGameListKey) => userGamesPath(uid, key).join("/");

/** fields: yalnızca Firestore'da okunacak alanlar (boş: hepsi) */
export async function readGameList(uid: string, key: UserGameListKey, fields: string[] = [], cfg: AdminConfig = adminConfig()): Promise<Row[]> {
  if (mode() !== "api") return fsList(path(uid, key), fields, cfg);
  const r = await apiFetch<Record<string, { itemId: string; createdAtMs: number | null; game: Record<string, any> }[]>>(
    `/internal/lists/${encodeURIComponent(uid)}?lists=${key}`
  );
  return (r[key] || []).map((i) => ({ id: i.itemId, data: { ...i.game, ...(i.createdAtMs != null ? { createdAt: new Date(i.createdAtMs) } : {}) } }));
}

export async function countGameLists(uid: string, keys: UserGameListKey[], cfg: AdminConfig = adminConfig()): Promise<number[]> {
  if (mode() !== "api") return Promise.all(keys.map((k) => fsCount(path(uid, k), undefined, cfg).catch(() => 0)));
  const r = await apiFetch<Record<UserGameListKey, number>>(`/users/${encodeURIComponent(uid)}/lists/counts`);
  return keys.map((k) => r[k] || 0);
}

/** "Yoksa yaz": aynı kimlik varsa (başka yazıcı önce davrandı) false. extra: yalnızca eklendiyse yazılır */
export async function createListItem(
  uid: string,
  key: UserGameListKey,
  id: string,
  data: Record<string, unknown>,
  cfg: AdminConfig,
  extra: WriteOp[] = []
): Promise<boolean> {
  if (mode() === "closed") return false;
  try {
    if (mode() !== "api") {
      await fsCommit([{ type: "set", path: `${path(uid, key)}/${id}`, data, mustNotExist: true }, ...extra], cfg);
      return true;
    }
    const { added } = await apiFetch<{ added: boolean }>(`/internal/lists/${encodeURIComponent(uid)}/${key}`, { method: "POST", body: { itemId: id, game: data } });
    if (added && extra.length) await fsCommit(extra, cfg).catch((e) => console.error("[lists] activity failed:", String(e?.message || e).slice(0, 120)));
    return added;
  } catch {
    return false;
  }
}
