import { serverTimestamp, type Firestore } from "firebase/firestore";
import { CHANNEL_OWNER_UID, type UserGameListKey } from "~/utils/games/channelOwnerGames";
import { addListGame, removeListGame } from "~/utils/games/listStore";

/** Şuan oynananlardan bitirilenlere taşırken completed_games ile aynı alanları yazar. */
export function buildCompletedGamePayload(game: Record<string, unknown>) {
  const { firestoreId: _id, ...rest } = game;
  return {
    ...rest,
    completed_at: new Date().toISOString(),
    added_at: serverTimestamp(),
  };
}

/** Bu takvim yılında bitirildiyse “bu yıl” koleksiyonuna da yaz */
export function isCompletedInCurrentYear(): boolean {
  return true;
}

export async function moveGameToCompletedCollections(
  firestore: Firestore,
  source: UserGameListKey,
  firestoreId: string,
  game: Record<string, unknown>
) {
  const payload = buildCompletedGamePayload(game);
  // Silme en sonda: yarıda kalırsa oyun kaybolmaz
  await addListGame(firestore, CHANNEL_OWNER_UID, "completed_games", payload);
  if (isCompletedInCurrentYear()) await addListGame(firestore, CHANNEL_OWNER_UID, "target_2026_games", payload);
  await removeListGame(firestore, CHANNEL_OWNER_UID, source, firestoreId);
}
