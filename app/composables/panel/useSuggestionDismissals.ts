import { arrayUnion, doc, getDoc, updateDoc } from "firebase/firestore";
import store from "~/store/store";

export type DismissalKind = "psn" | "steam" | "friend" | "completed";

/**
 * Radar önerilerinde “Kaldır”lanan öğeleri hesaba (Firestore) kaydeder.
 * Yalnızca localStorage kullanılınca telefon / PWA / başka tarayıcıda
 * aynı öneriler tekrar çıkıyordu.
 *
 * Alan: registered_users/{uid}.suggestionDismissed.{kind} = string[]
 */
export function useSuggestionDismissals() {
  const { $firestore } = useNuxtApp();
  const _store = store();

  async function pull(kind: DismissalKind): Promise<string[]> {
    const uid = _store.user?.uid;
    if (!uid || !$firestore) return [];
    try {
      const snap = await getDoc(doc($firestore, "registered_users", uid));
      const arr = (snap.data() as any)?.suggestionDismissed?.[kind];
      return Array.isArray(arr) ? arr.map(String).filter(Boolean) : [];
    } catch {
      return [];
    }
  }

  async function push(kind: DismissalKind, ids: Array<string | number>) {
    const uid = _store.user?.uid;
    const list = [...new Set(ids.map(String).filter(Boolean))];
    if (!uid || !$firestore || !list.length) return;
    try {
      await updateDoc(doc($firestore, "registered_users", uid), {
        [`suggestionDismissed.${kind}`]: arrayUnion(...list),
      });
    } catch {
      // ağ / izin hatası: localStorage yine de çalışır
    }
  }

  /**
   * Yerel + uzak listeyi birleştirir; yerelde olup uzakta olmayanları yükler.
   * @returns birleşik id listesi (string)
   */
  async function merge(
    kind: DismissalKind,
    local: Iterable<string | number>
  ): Promise<string[]> {
    const remote = await pull(kind);
    const remoteSet = new Set(remote);
    const localList = [...local].map(String).filter(Boolean);
    const missing = localList.filter((id) => !remoteSet.has(id));
    if (missing.length) void push(kind, missing);
    return [...new Set([...remote, ...localList])];
  }

  return { pull, push, merge };
}
