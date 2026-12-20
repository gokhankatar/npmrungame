/**
 * Oyun listelerinin (Oynuyorum, Bitirdiklerim, Bu yıl, Radar, Bir ara) tek giriş noktası.
 * NUXT_PUBLIC_LISTS_BACKEND seçer: "firestore" eski sistem, "api" yeni sistem (PostgreSQL),
 * "closed" veri kopyalanırken kısa bakım (okunur, yazılmaz).
 * Cevaplar Firestore anlık görüntüsü biçimindedir; geçiş oturunca Firestore yolu silinir.
 */
import {
  addDoc,
  deleteDoc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { toRaw } from "vue";
import { gameDoc, gamesCollection, type UserGameListKey } from "~/utils/games/channelOwnerGames";

type Game = Record<string, any>;
export type ListDoc = { id: string; data: () => Game };
export type ListDocs = { docs: ListDoc[]; size: number };
type ApiItem = { itemId: string; createdAtMs: number | null; game: Game };

let mode = "firestore";
let token: () => Promise<string | null> = async () => null;
let myUid: () => string | null = () => null;
/** Uygulama açılırken bir kez (plugins/lists.client.ts) */
export function setupListStore(o: { mode: string; token: typeof token; uid: typeof myUid }) {
  mode = o.mode;
  token = o.token;
  myUid = o.uid;
}
const onApi = () => mode === "api";
function assertOpen() {
  if (mode === "closed") throw new Error("Listeler birkaç dakikalığına bakımda. Biraz sonra yeniden dene.");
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

// ---- tarih: api metin döndürür, sayfalar Firestore Timestamp bekler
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
  const now = serverTimestamp();
  const enc = (v: unknown): unknown => {
    if (v instanceof Timestamp) return v.toDate().toISOString();
    if (v && typeof v === "object" && typeof (v as any).isEqual === "function") {
      if ((v as any).isEqual(now)) return new Date().toISOString();
      throw new Error("listeye yazılamayan alan türü");
    }
    if (Array.isArray(v)) return v.map(enc);
    const raw = v && typeof v === "object" ? toRaw(v) : v;
    return isPlain(raw) ? Object.fromEntries(Object.entries(raw).map(([k, x]) => [k, enc(x)])) : raw;
  };
  const { createdAt: _, ...rest } = game;
  return enc({ ...rest }) as Game;
}

// ---- okuma
export async function getListDocs(firestore: Firestore, uid: string, key: UserGameListKey, max?: number): Promise<ListDocs> {
  if (!onApi()) {
    const col = gamesCollection(firestore, uid, key);
    const snap = await getDocs(max ? query(col, limit(max)) : col);
    return { docs: snap.docs, size: snap.size };
  }
  const path = uid === myUid() ? "/me" : `/u/${encodeURIComponent(uid)}`;
  const items = (await api<Record<string, ApiItem[]>>(`${path}?lists=${key}`))[key] || [];
  const docs = (max ? items.slice(0, max) : items).map(toDoc);
  return { docs, size: docs.length };
}

export async function getListGame(firestore: Firestore, uid: string, key: UserGameListKey, id: string): Promise<ListDoc | null> {
  if (onApi()) return (await getListDocs(firestore, uid, key)).docs.find((d) => d.id === id) || null;
  const snap = await getDoc(gameDoc(firestore, uid, key, id));
  return snap.exists() ? { id: snap.id, data: () => snap.data() as Game } : null;
}

const counting = new Map<string, Promise<Record<UserGameListKey, number>>>();
export async function countList(firestore: Firestore, uid: string, key: UserGameListKey): Promise<number> {
  if (!onApi()) return (await getCountFromServer(gamesCollection(firestore, uid, key))).data().count;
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

export async function addListGame(firestore: Firestore, uid: string, key: UserGameListKey, game: Game): Promise<void> {
  assertOpen();
  if (onApi()) await api(pathOf(uid, key), "POST", { game: toApiGame(game) });
  else await addDoc(gamesCollection(firestore, uid, key), game);
}

/** Bu kimlikte kayıt yoksa ekler. Dönüş: eklendi mi */
export async function createListGame(firestore: Firestore, uid: string, key: UserGameListKey, id: string, game: Game): Promise<boolean> {
  assertOpen();
  if (onApi()) return (await api<{ added: boolean }>(pathOf(uid, key), "POST", { itemId: id, game: toApiGame(game) })).added;
  const ref = gameDoc(firestore, uid, key, id);
  return runTransaction(firestore, async (t) => {
    if ((await t.get(ref)).exists()) return false;
    t.set(ref, game);
    return true;
  });
}

export async function patchListGame(firestore: Firestore, uid: string, key: UserGameListKey, id: string, patch: Game): Promise<void> {
  assertOpen();
  if (onApi()) await api(`${pathOf(uid, key)}/${encodeURIComponent(id)}`, "PATCH", toApiGame(patch));
  else await updateDoc(gameDoc(firestore, uid, key, id), patch);
}

export async function removeListGame(firestore: Firestore, uid: string, key: UserGameListKey, id: string): Promise<void> {
  await removeListGames(firestore, uid, key, [id]);
}

/** Zaten silinmiş kayıt hata sayılmaz */
export async function removeListGames(firestore: Firestore, uid: string, key: UserGameListKey, ids: string[]): Promise<void> {
  assertOpen();
  const list = [...new Set(ids.filter(Boolean))];
  if (onApi()) {
    const path = pathOf(uid, key);
    for (const id of list) {
      await api(`${path}/${encodeURIComponent(id)}`, "DELETE").catch((e) => {
        if (Number(e?.statusCode || e?.response?.status) !== 404) throw e;
      });
    }
    return;
  }
  for (let i = 0; i < list.length; i += 400) {
    const batch = writeBatch(firestore);
    for (const id of list.slice(i, i + 400)) batch.delete(gameDoc(firestore, uid, key, id));
    await batch.commit();
  }
}

/** Hesap silinirken oyuncunun bütün listeleri */
export async function clearLists(firestore: Firestore, uid: string, keys: UserGameListKey[]): Promise<void> {
  assertOpen();
  if (onApi()) return void (await api(`/u/${encodeURIComponent(uid)}`, "DELETE"));
  for (const key of keys) await removeListGames(firestore, uid, key, (await getListDocs(firestore, uid, key)).docs.map((d) => d.id));
}
