import { addDoc, getDocs, runTransaction, type Firestore } from "firebase/firestore";
import { autoDocId, listItemKey } from "~/utils/games/autoListId";
import { gameDoc, gamesCollection, type UserGameListKey } from "~/utils/games/channelOwnerGames";

type AnyGame = Record<string, any>;

export { listHasGame, sameGame } from "~/utils/games/sameGame";

/** Listeyi Firestore'dan okur (listeler küçük). */
export async function loadList(
  firestore: Firestore,
  uid: string,
  key: "current_games" | "completed_games" | "target_2026_games"
): Promise<AnyGame[]> {
  const snap = await getDocs(gamesCollection(firestore, uid, key));
  return snap.docs.map((d) => d.data());
}

/**
 * Oyunu listeye EN FAZLA BİR KEZ ekler: sabit belge kimliğiyle (auto_<anahtar>) transaction içinde
 * "yoksa yaz". Sunucu (cron) aynı kimliği kullandığı için ikisi aynı anda yazsa da çift kayıt oluşmaz.
 * Anahtarı olmayan (kimliksiz) oyunda normal ekleme yapılır. Dönüş: yazıldı mı.
 */
export async function addListOnce(
  firestore: Firestore,
  uid: string,
  key: UserGameListKey,
  item: AnyGame,
  payload: Record<string, unknown>
): Promise<boolean> {
  const id = autoDocId(listItemKey(item));
  if (!id) {
    await addDoc(gamesCollection(firestore, uid, key), payload);
    return true;
  }
  const ref = gameDoc(firestore, uid, key, id);
  return runTransaction(firestore, async (t) => {
    const snap = await t.get(ref);
    if (snap.exists()) return false;
    t.set(ref, payload);
    return true;
  });
}
