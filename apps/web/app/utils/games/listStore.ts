/** Oyun listelerinin (Oynuyorum, Bitirdiklerim, Bu yıl, Radar, Bir ara) tek giriş noktası: /api/lists → PostgreSQL */
import { isServerTimestamp, Timestamp } from "~/data/docs";
import { toRaw } from "vue";
import type { UserGameListKey } from "~/utils/games/channelOwnerGames";

type Game = Record<string, any>;
export type ListDoc = { id: string; data: () => Game };
export type ListDocs = { docs: ListDoc[]; size: number };
type ApiItem = { itemId: string; createdAtMs: number | null; game: Game };

let token: () => Promise<string | null> = async () => null;
let myUid: () => string | null = () => null;
/** Uygulama açılırken bir kez (plugins/lists.client.ts) */
export function setupListStore(o: { token: typeof token; uid: typeof myUid }) {
  token = o.token;
  myUid = o.uid;
}
async function api<T>(path: string, method: "GET" | "POST" | "PATCH" | "DELETE" = "GET", body?: unknown): Promise<T> {
  const t = method !== "GET" || path.startsWith("/me") ? await token() : null;
  return (await $fetch(`/api/lists${path}`, {
    method,
    ...(body ? { body: body as Record<string, unknown> } : {}),
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    retry: 0,
  })) as T;
}

// ---- tarih: api metin döndürür, sayfalar Timestamp bekler
const DATE_FIELDS = ["added_at", "updatedAt", "playNotesUpdatedAt"];
const toDoc = (i: ApiItem): ListDoc => {
  const g: Game = { ...i.game };
  if (i.createdAtMs != null) g.createdAt = Timestamp.fromMillis(i.createdAtMs);
  for (const f of DATE_FIELDS) {
    const ms = typeof g[f] === "string" ? Date.parse(g[f]) : NaN;
    if (Number.isFinite(ms)) g[f] = Timestamp.fromMillis(ms);
  }
  return { id: i.itemId, data: () => ({ ...g }) };
};
const isPlain = (v: unknown): v is Game => !!v && Object.getPrototypeOf(v) === Object.prototype;
/** Timestamp → metin, serverTimestamp() → şimdi. createdAt sunucudan verilir */
export function toApiGame(game: Game): Game {
  const enc = (v: unknown): unknown => {
    if (v instanceof Timestamp) return v.toDate().toISOString();
    if (isServerTimestamp(v)) return new Date().toISOString();
    if (Array.isArray(v)) return v.map(enc);
    const raw = v && typeof v === "object" ? toRaw(v) : v;
    return isPlain(raw) ? Object.fromEntries(Object.entries(raw).map(([k, x]) => [k, enc(x)])) : raw;
  };
  const { createdAt: _, ...rest } = game;
  return enc({ ...rest }) as Game;
}

// ---- okuma
export async function getListDocs(uid: string, key: UserGameListKey, max?: number): Promise<ListDocs> {
  const path = uid === myUid() ? "/me" : `/u/${encodeURIComponent(uid)}`;
  const items = (await api<Record<string, ApiItem[]>>(`${path}?lists=${key}`))[key] || [];
  const docs = (max ? items.slice(0, max) : items).map(toDoc);
  return { docs, size: docs.length };
}

export async function getListGame(uid: string, key: UserGameListKey, id: string): Promise<ListDoc | null> {
  return (await getListDocs(uid, key)).docs.find((d) => d.id === id) || null;
}

const counting = new Map<string, Promise<Record<UserGameListKey, number>>>();
export async function countList(uid: string, key: UserGameListKey): Promise<number> {
  // Aynı oyuncunun listeleri peş peşe sorulur: tek istekte hepsi gelir
  let p = counting.get(uid);
  if (!p) {
    p = api<Record<UserGameListKey, number>>(`/u/${encodeURIComponent(uid)}/counts`).finally(() => counting.delete(uid));
    counting.set(uid, p);
  }
  return (await p)[key];
}

// ---- yazma (başkasının listesini yalnızca yönetim değiştirebilir; sunucu denetler)
const pathOf = (uid: string, key: UserGameListKey) => (uid === myUid() ? `/me/${key}` : `/u/${encodeURIComponent(uid)}/${key}`);

export async function addListGame(uid: string, key: UserGameListKey, game: Game): Promise<void> {
  await api(pathOf(uid, key), "POST", { game: toApiGame(game) });
}

/** Bu kimlikte kayıt yoksa ekler. Dönüş: eklendi mi */
export async function createListGame(uid: string, key: UserGameListKey, id: string, game: Game): Promise<boolean> {
  return (await api<{ added: boolean }>(pathOf(uid, key), "POST", { itemId: id, game: toApiGame(game) })).added;
}

export async function patchListGame(uid: string, key: UserGameListKey, id: string, patch: Game): Promise<void> {
  await api(`${pathOf(uid, key)}/${encodeURIComponent(id)}`, "PATCH", toApiGame(patch));
}

export async function removeListGame(uid: string, key: UserGameListKey, id: string): Promise<void> {
  await removeListGames(uid, key, [id]);
}

/** Zaten silinmiş kayıt hata sayılmaz */
export async function removeListGames(uid: string, key: UserGameListKey, ids: string[]): Promise<void> {
  const path = pathOf(uid, key);
  for (const id of new Set(ids.filter(Boolean))) {
    await api(`${path}/${encodeURIComponent(id)}`, "DELETE").catch((e) => {
      if (Number(e?.statusCode || e?.response?.status) !== 404) throw e;
    });
  }
}

/** Hesap silinirken oyuncunun bütün listeleri */
export async function clearLists(uid: string): Promise<void> {
  await api(`/u/${encodeURIComponent(uid)}`, "DELETE");
}
