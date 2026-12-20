import {
  collection,
  getDocs,
  query,
  where,
  type Firestore,
} from "firebase/firestore";
import type { ChatConversation } from "~/utils/social/chat";

/**
 * Konuşma listesi + okunmamış sayısı (modül düzeyinde paylaşılır).
 * Yoklamayı `useFriendInbox` yapar (aynı zil aralığı) — burada sadece durum + yükleme.
 */
const conversations = ref<ChatConversation[]>([]);
const loaded = ref(false);

export async function refreshChatConversations(
  firestore: Firestore,
  uid: string
) {
  try {
    const snap = await getDocs(
      query(
        collection(firestore, "conversations"),
        where("participants", "array-contains", uid)
      )
    );
    const rows: ChatConversation[] = [];
    for (const d of snap.docs) {
      const data = d.data() as Record<string, any>;
      const parts = Array.isArray(data.participants)
        ? (data.participants as string[])
        : [];
      const otherUid = parts.find((p) => p !== uid) || "";
      if (!otherUid) continue;
      const lastAtMs = Number(data.lastAtMs || 0);
      const lastFrom = String(data.lastFrom || "");
      const readAt = Number(data.readAt?.[uid] || 0);
      rows.push({
        id: d.id,
        otherUid,
        lastText: String(data.lastText || ""),
        lastFrom,
        lastAtMs,
        unread: !!lastFrom && lastFrom !== uid && lastAtMs > readAt,
      });
    }
    conversations.value = rows.sort((a, b) => b.lastAtMs - a.lastAtMs);
    loaded.value = true;
  } catch {
    /* kurallar henüz yayında değilse sessiz geç */
  }
}

export function setChatConversationRead(otherUid: string) {
  const row = conversations.value.find((c) => c.otherUid === otherUid);
  if (row) row.unread = false;
}

export function useChatInbox() {
  const unreadCount = computed(
    () => conversations.value.filter((c) => c.unread).length
  );
  return { conversations, loaded, unreadCount };
}
