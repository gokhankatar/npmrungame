import { addListGame, createListGame, getListDocs } from "~/utils/games/listStore";
import type { Firestore } from "firebase/firestore";
import { autoDocId, listItemKey } from "~/utils/games/autoListId";
import type { UserGameListKey } from "~/utils/games/channelOwnerGames";

type AnyGame = Record<string, any>;

export { listHasGame, sameGame } from "~/utils/games/sameGame";

/** Listeyi Firestore'dan okur (listeler küçük). */
export async function loadList(
  firestore: Firestore,
  uid: string,
  key: "current_games" | "completed_games" | "target_2026_games"
): Promise<AnyGame[]> {
  const snap = await getListDocs(firestore, uid, key);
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
    await addListGame(firestore, uid, key, payload);
    return true;
  }
  return createListGame(firestore, uid, key, id, payload);
}
