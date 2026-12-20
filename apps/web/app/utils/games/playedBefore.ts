import { arrayUnion, doc, updateDoc, type Firestore } from "firebase/firestore";

/**
 * "Bunu daha önce oynadım / bitirdim": hiçbir listeye yazılmaz, yalnızca bir daha önerilmez (sunucuda knownGames okur).
 * Bitirdiklerim'i yalnızca otomatik takip doldurur (ana hikâye süresi ya da tüm başarımlar).
 */
export const addPlayedBefore = (firestore: Firestore, uid: string, ids: number[]) =>
  updateDoc(doc(firestore, "registered_users", uid), { "suggestionDismissed.played": arrayUnion(...ids.map(String)) });
