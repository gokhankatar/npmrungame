import { arrayUnion, doc, updateDoc, type Db } from "~/data/docs";

/**
 * "Bunu daha önce oynadım / bitirdim": hiçbir listeye yazılmaz, yalnızca bir daha önerilmez (sunucuda knownGames okur).
 * Bitirdiklerim'i yalnızca otomatik takip doldurur (ana hikâye süresi ya da tüm başarımlar).
 */
export const addPlayedBefore = (db: Db, uid: string, ids: number[]) =>
  updateDoc(doc(db, "registered_users", uid), { "suggestionDismissed.played": arrayUnion(...ids.map(String)) });
