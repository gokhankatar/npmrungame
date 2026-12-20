import type { ChatConversation } from "~/utils/social/chat";
import { chatOnApi, fetchConversations } from "~/utils/social/chatStore";
import { desktopApp } from "~/utils/desktop/desktopApp";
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

/** Panelin çatısı bir kez çağırır: bağlantıyı açar, haber geldikçe listeyi yeniler, masaüstünde bildirim gösterir */
export function useChatLive(uid: () => string | null | undefined, nameOf: (uid: string) => string | undefined) {
  if (!chatOnApi()) return;
  const app = desktopApp();
  const router = useRouter();
  const { unreadCount } = useChatInbox();
  if (app) watch(unreadCount, (n) => app.setUnread(n), { immediate: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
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
      ...(app
        ? [
            onLive("chat.message", ({ other, message }) => {
              if (message.from !== uid()) app.notify({ title: nameOf(other) || tt("Yeni mesaj"), body: message.text, path: `/dashboard/messages?with=${other}` });
            }),
            app.onOpenPath((path) => void router.push(path)),
          ]
        : []),
    ];
  });
  onUnmounted(() => {
    clearTimeout(timer);
    offs.forEach((off) => off());
  });
}
