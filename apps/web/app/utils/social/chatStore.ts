/** Mesajların tek giriş noktası: yazma /api/chat, anlık haber WebSocket */
import { liveReady, onLive, sendLive } from "~/utils/live/liveSocket";
import type { ChatConversation, ChatMessage } from "~/utils/social/chat";

/** Canlı bağlantı yokken açık sohbet bu aralıkla yoklanır */
const POLL_MS = 5_000;

let token: () => Promise<string | null> = async () => null;
/** Uygulama açılırken bir kez (plugins/1.session.client.ts) */
export function setupChatStore(o: { token: typeof token }) {
  token = o.token;
}

async function api<T>(path: string, method: "GET" | "POST" | "DELETE" = "GET", body?: Record<string, unknown>): Promise<T> {
  const t = await token();
  return (await $fetch(`/api/chat${path}`, {
    method,
    body,
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    retry: 0,
    timeout: 12_000,
  })) as T;
}
const at = (other: string) => `/${encodeURIComponent(other)}`;

export const fetchConversations = () => api<ChatConversation[]>("");

/** read: okundu · archive/unarchive: yalnızca bende · clear: geçmiş yalnızca bende gizlenir */
export async function setChatState(other: string, action: "read" | "archive" | "unarchive" | "clear"): Promise<void> {
  await api(`${at(other)}/state`, "POST", { action });
}

// ---- açık sohbet
type ThreadEvents = {
  /** Eskiden yeniye; gönderilmekte olanlar "pending" */
  onMessages: (list: ChatMessage[]) => void;
  /** Karşı tarafın son okuduğu an */
  onPeerRead: (ms: number) => void;
  onTyping: () => void;
  onError: (e: unknown) => void;
};
export type ChatThread = {
  send: (text: string) => Promise<void>;
  remove: (m: ChatMessage) => Promise<void>;
  typing: () => void;
  stop: () => void;
};

export function openThread(me: string, other: string, on: ThreadEvents): ChatThread {
  let saved: ChatMessage[] = [];
  let pending: ChatMessage[] = [];
  let loaded = false;
  let stopped = false;
  let loading = false;
  let again = false;
  let lastTyping = 0;

  const emit = () => {
    if (stopped || !loaded) return;
    const ids = new Set(saved.map((m) => m.id));
    on.onMessages([...saved, ...pending.filter((m) => !ids.has(m.id))]);
  };
  // Okuma sürerken bir şey değişirse gelecek cevap eski kalmış olabilir: bitince bir kez daha okunur
  const touched = () => {
    if (loading) again = true;
  };
  const add = (m: ChatMessage) => {
    touched();
    saved = [...saved.filter((x) => x.id !== m.id), m].sort((a, b) => a.createdAtMs - b.createdAtMs);
    pending = pending.filter((x) => x.id !== m.id);
    emit();
  };
  const drop = (id: string) => {
    touched();
    saved = saved.filter((x) => x.id !== id);
    emit();
  };
  async function load() {
    if (loading) return void (again = true);
    loading = true;
    try {
      do {
        again = false;
        const r = await api<{ messages: ChatMessage[]; peerReadAtMs: number }>(at(other));
        if (stopped) return;
        if (again && loaded) continue;
        saved = r.messages;
        loaded = true;
        on.onPeerRead(r.peerReadAtMs);
        emit();
      } while (again);
    } catch (e) {
      if (!stopped && !loaded) on.onError(e);
    } finally {
      loading = false;
    }
  }
  const here = (fn: (m: Record<string, any>) => void) => (m: Record<string, any>) => {
    if (m.other === other) fn(m);
  };
  const offs = [
    onLive("ready", () => void load()),
    onLive("chat.message", here((m) => add(m.message as ChatMessage))),
    onLive("chat.deleted", here((m) => drop(String(m.id)))),
    onLive("chat.read", here((m) => {
      if (!m.mine) on.onPeerRead(Number(m.atMs) || 0);
    })),
    onLive("chat.typing", here(() => on.onTyping())),
  ];
  const timer = setInterval(() => {
    if (!liveReady.value && !document.hidden) void load();
  }, POLL_MS);
  void load();

  return {
    async send(text) {
      const id = crypto.randomUUID();
      const post = () => api<ChatMessage>(`${at(other)}/messages`, "POST", { id, text });
      pending = [...pending, { id, from: me, text, createdAtMs: Date.now(), pending: true }];
      emit();
      try {
        // Cevap gelmeden bağlantı koptuysa aynı kimlikle bir kez daha: sunucu ikinci kez yazmaz
        add(
          await post().catch((e) => {
            if (e?.response) throw e;
            return post();
          })
        );
      } catch (e) {
        pending = pending.filter((m) => m.id !== id);
        emit();
        throw e;
      }
    },
    async remove(m) {
      await api(`${at(other)}/messages/${encodeURIComponent(m.id)}`, "DELETE");
      drop(m.id);
    },
    typing() {
      if (Date.now() - lastTyping < 2_500) return;
      lastTyping = Date.now();
      sendLive({ type: "typing", to: other });
    },
    stop() {
      stopped = true;
      clearInterval(timer);
      offs.forEach((off) => off());
    },
  };
}
