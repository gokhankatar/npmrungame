import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  type Firestore,
} from "firebase/firestore";

export function friendSocialRef(
  firestore: Firestore,
  uid: string,
  otherUid: string
) {
  return doc(firestore, "registered_users", uid, "social", otherUid);
}

export function friendNotifRef(
  firestore: Firestore,
  uid: string,
  id: string
) {
  return doc(firestore, "registered_users", uid, "notifications", id);
}

export function friendProfileLabel(
  data: Record<string, any> | null | undefined,
  fallback = "Oyuncu"
) {
  if (!data) return fallback;
  const full = [data.firstName, data.lastName].filter(Boolean).join(" ").trim();
  return (
    full ||
    String(data.displayName || data.username || data.email || "").trim() ||
    fallback
  );
}

export function friendProfilePhoto(
  data: Record<string, any> | null | undefined
) {
  if (!data) return null;
  return (data.avatarUrl || data.photoURL || null) as string | null;
}

export async function writeFriendRequest(
  firestore: Firestore,
  fromUid: string,
  toUid: string,
  from: { name: string; photo: string | null },
  to?: { name: string; photo: string | null }
) {
  if (!fromUid || !toUid || fromUid === toUid) return;

  const base = {
    status: "pending",
    initiatedBy: fromUid,
    fromDisplayName: from.name,
    fromPhotoURL: from.photo,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  // Her dokümanda peer* = o satırdaki “karşı taraf” (listelerde doğru isim için)
  await Promise.all([
    setDoc(
      friendSocialRef(firestore, fromUid, toUid),
      {
        ...base,
        peerDisplayName: to?.name || "",
        peerPhotoURL: to?.photo || null,
      },
      { merge: true }
    ),
    setDoc(
      friendSocialRef(firestore, toUid, fromUid),
      {
        ...base,
        peerDisplayName: from.name,
        peerPhotoURL: from.photo,
      },
      { merge: true }
    ),
  ]);

  await setDoc(
    friendNotifRef(firestore, toUid, `friend_request_${fromUid}`),
    {
      type: "friend_request",
      fromUid,
      fromName: from.name,
      fromPhoto: from.photo,
      read: false,
      createdAt: serverTimestamp(),
      createdAtMs: Date.now(),
    },
    { merge: true }
  ).catch(() => null);
}

export async function writeFriendAccept(
  firestore: Firestore,
  meUid: string,
  otherUid: string,
  me: { name: string; photo: string | null }
) {
  if (!meUid || !otherUid) return;

  await Promise.all([
    setDoc(
      friendSocialRef(firestore, meUid, otherUid),
      {
        status: "accepted",
        initiatedBy: otherUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ),
    setDoc(
      friendSocialRef(firestore, otherUid, meUid),
      {
        status: "accepted",
        initiatedBy: otherUid,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    ),
  ]);

  await Promise.all([
    // Bildirim silinmez: okundu + "kabul edildi" olarak arşivde kalır
    setDoc(
      friendNotifRef(firestore, meUid, `friend_request_${otherUid}`),
      { read: true, resolved: "accepted" },
      { merge: true }
    ).catch(() => null),
    setDoc(
      friendNotifRef(
        firestore,
        otherUid,
        `friend_accepted_${meUid}_${Date.now()}`
      ),
      {
        type: "friend_accepted",
        fromUid: meUid,
        fromName: me.name,
        fromPhoto: me.photo,
        read: false,
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      }
    ).catch(() => null),
  ]);
}

/** Owner → kullanıcı: yönetici atandı / geri alındı bildirimi */
export async function writeRoleChangeNotification(
  firestore: Firestore,
  toUid: string,
  role: "manager" | "senior" | "user",
  from: { uid: string; name: string; photo: string | null }
) {
  if (!toUid || !from.uid || toUid === from.uid) return;
  const type =
    role === "senior"
      ? "role_senior"
      : role === "manager"
        ? "role_manager"
        : "role_user";
  await setDoc(
    friendNotifRef(firestore, toUid, `${type}_${from.uid}_${Date.now()}`),
    {
      type,
      fromUid: from.uid,
      fromName: from.name,
      fromPhoto: from.photo,
      read: false,
      createdAt: serverTimestamp(),
      createdAtMs: Date.now(),
    }
  ).catch(() => null);
}

export async function writeFriendRemove(
  firestore: Firestore,
  meUid: string,
  otherUid: string
) {
  if (!meUid || !otherUid) return;
  await Promise.all([
    deleteDoc(friendSocialRef(firestore, meUid, otherUid)).catch(() => null),
    deleteDoc(friendSocialRef(firestore, otherUid, meUid)).catch(() => null),
    deleteDoc(
      friendNotifRef(firestore, meUid, `friend_request_${otherUid}`)
    ).catch(() => null),
    deleteDoc(
      friendNotifRef(firestore, otherUid, `friend_request_${meUid}`)
    ).catch(() => null),
  ]);
}
