import type { ChatConversation } from "~/utils/social/chat";
import { chatOnApi, fetchConversations } from "~/utils/social/chatStore";
import { liveReady, onLive, useLiveConnection } from "~/utils/live/liveSocket";

/**
 * Konuşma listesi + okunmamış sayısı (modül düzeyinde paylaşılır).
 * Canlı bağlantı varken haber geldikçe yenilenir; yokken `useFriendInbox` zil aralığıyla yoklar.
 */
const conversations = ref<ChatConversation[]>([]);
const loaded = ref(false);
let turn = 0;
let loadedFor = "";

export async function refreshChatConversations(uid: string) {
  const mine = ++turn;
  try {
    const rows = await fetchConversations(uid);
    // Daha yeni bir okuma başladıysa bu cevap eskidir
    if (mine !== turn) return;
    conversations.value = rows;
    loaded.value = true;
    loadedFor = uid;
  } catch {
    /* sıradaki yoklamada yeniden denenir */
  }
}

/** Aralıklı yoklama: canlı bağlantı listeyi zaten güncel tutuyorsa boşuna sorma */
export async function pollChatConversations(uid: string) {
  if (chatOnApi() && liveReady.value && loadedFor === uid) return;
  await refreshChatConversations(uid);
}

export function setChatConversationRead(otherUid: string) {
  const row = conversations.value.find((c) => c.otherUid === otherUid);
  if (row) row.unread = false;
}

export function useChatInbox() {
  const unreadCount = computed(() => conversations.value.filter((c) => c.unread).length);
  return { conversations, loaded, unreadCount };
}

/** Panel ve masaüstü köprüsü aynı anda dinlese de liste bir kez yenilensin */
let timer: ReturnType<typeof setTimeout> | undefined;

/** Bağlantıyı açar, haber geldikçe konuşma listesini yeniler (panelin çatısı, masaüstü uygulamasında her sayfa) */
export function useChatLive(uid: () => string | null | undefined) {
  if (!chatOnApi()) return;
  let offs: (() => void)[] = [];
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const u = uid();
      if (u) void refreshChatConversations(u);
    }, 120);
  };
  onMounted(() => {
    offs = [
      ...["ready", "chat.message", "chat.deleted", "chat.list"].map((t) => onLive(t, soon)),
      onLive("chat.read", (m) => m.mine && soon()),
      useLiveConnection(),
    ];
  });
  onUnmounted(() => offs.forEach((off) => off()));
}
