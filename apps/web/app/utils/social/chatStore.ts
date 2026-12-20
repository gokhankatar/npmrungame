/**
 * Mesajların tek giriş noktası. NUXT_PUBLIC_CHAT_BACKEND seçer: "firestore" eski sistem,
 * "api" yeni sistem (PostgreSQL + WebSocket), "closed" veri kopyalanırken kısa bakım (okunur, yazılmaz).
 * Geçiş oturunca Firestore yolu silinir.
 */
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import { liveReady, onLive, sendLive } from "~/utils/live/liveSocket";
import { CHAT_THREAD_LIMIT, chatConversationId, type ChatConversation, type ChatMessage } from "~/utils/social/chat";

/** Canlı bağlantı yokken açık sohbet bu aralıkla yoklanır */
const POLL_MS = 5_000;

let mode = "firestore";
let token: () => Promise<string | null> = async () => null;
let fs: () => Firestore = () => {
  throw new Error("chatStore kurulmadı");
};
/** Uygulama açılırken bir kez (plugins/chat.client.ts) */
export function setupChatStore(o: { mode: string; token: typeof token; firestore: typeof fs }) {
  mode = o.mode;
  token = o.token;
  fs = o.firestore;
}
export const chatOnApi = () => mode === "api";
function assertOpen() {
  if (mode === "closed") throw new Error("Mesajlar birkaç dakikalığına bakımda.");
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

// ---- sohbet listesi
type Archive = { archivedAtMs: number; clearedAtMs: number };
/** Eski sistemde arşiv bilgisi ayrı durur; sayfa başına bir kez okunur, sonra burada güncellenir */
let archive: { me: string; rows: Map<string, Archive> } | null = null;
async function archiveOf(me: string) {
  if (archive?.me === me) return archive.rows;
  const snap = await getDocs(collection(fs(), "registered_users", me, "chat_archive"));
  const rows = new Map(
    snap.docs.map((d) => [d.id, { archivedAtMs: Number(d.data().archivedAtMs || 0), clearedAtMs: Number(d.data().clearedAtMs || 0) }])
  );
  archive = { me, rows };
  return rows;
}

export async function fetchConversations(me: string): Promise<ChatConversation[]> {
  if (chatOnApi()) return api<ChatConversation[]>("");
  const [snap, arch] = await Promise.all([
    getDocs(query(collection(fs(), "conversations"), where("participants", "array-contains", me))),
    archiveOf(me).catch(() => new Map<string, Archive>()),
  ]);
  const rows = snap.docs.flatMap((d): ChatConversation[] => {
    const data = d.data();
    const otherUid = (Array.isArray(data.participants) ? (data.participants as string[]) : []).find((p) => p !== me);
    if (!otherUid) return [];
    const lastAtMs = Number(data.lastAtMs || 0);
    const lastFrom = String(data.lastFrom || "");
    return [
      {
        id: d.id,
        otherUid,
        lastText: String(data.lastText || ""),
        lastFrom,
        lastAtMs,
        unread: !!lastFrom && lastFrom !== me && lastAtMs > Number(data.readAt?.[me] || 0),
        ...(arch.get(otherUid) ?? { archivedAtMs: 0, clearedAtMs: 0 }),
      },
    ];
  });
  return rows.sort((a, b) => b.lastAtMs - a.lastAtMs);
}

/** read: okundu · archive/unarchive: yalnızca bende · clear: geçmiş yalnızca bende gizlenir */
export async function setChatState(me: string, other: string, action: "read" | "archive" | "unarchive" | "clear", lastAtMs = 0): Promise<void> {
  if (chatOnApi()) return void (await api(`${at(other)}/state`, "POST", { action }));
  assertOpen();
  if (action === "read") {
    return updateDoc(doc(fs(), "conversations", chatConversationId(me, other)), { [`readAt.${me}`]: Date.now() });
  }
  const now = Math.max(Date.now(), lastAtMs);
  const patch = action === "clear" ? { clearedAtMs: now, archivedAtMs: 0 } : { archivedAtMs: action === "archive" ? now : 0 };
  await setDoc(doc(fs(), "registered_users", me, "chat_archive", other), patch, { merge: true });
  const rows = await archiveOf(me);
  rows.set(other, { ...(rows.get(other) ?? { archivedAtMs: 0, clearedAtMs: 0 }), ...patch });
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
  remove: (m: ChatMessage, wasLast: boolean, deletedPreview: string) => Promise<void>;
  typing: () => void;
  stop: () => void;
};

export const openThread = (me: string, other: string, on: ThreadEvents): ChatThread =>
  chatOnApi() ? apiThread(me, other, on) : firestoreThread(me, other, on);

function apiThread(me: string, other: string, on: ThreadEvents): ChatThread {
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

function firestoreThread(me: string, other: string, on: ThreadEvents): ChatThread {
  const conv = doc(fs(), "conversations", chatConversationId(me, other));
  let stopped = false;
  let failed = false;
  let count = 0;
  let offMessages = () => {};
  let offConv: (() => void) | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  /** Konuşma belgesi ilk mesajdan sonra oluşur; yoksa kural reddeder → kısa aralıkla yeniden dene */
  function watchConv() {
    if (offConv || stopped) return;
    offConv = onSnapshot(
      conv,
      (snap) => on.onPeerRead(Number(snap.data()?.readAt?.[other] || 0) || 0),
      () => {
        offConv?.();
        offConv = null;
        clearTimeout(retry);
        retry = setTimeout(() => count && watchConv(), 2500);
      }
    );
  }
  function watchMessages() {
    failed = false;
    offMessages = onSnapshot(
      query(collection(conv, "messages"), orderBy("createdAtMs", "desc"), limit(CHAT_THREAD_LIMIT)),
      (snap) => {
        const list = snap.docs.map((d): ChatMessage => {
          const data = d.data({ serverTimestamps: "estimate" });
          return {
            id: d.id,
            from: String(data.from || ""),
            text: String(data.text || ""),
            createdAtMs: Number(data.createdAtMs || 0),
            pending: d.metadata.hasPendingWrites,
          };
        });
        count = list.length;
        on.onMessages(list.reverse());
        if (count) watchConv();
      },
      (e) => {
        failed = true;
        on.onError(e);
      }
    );
  }
  watchMessages();

  return {
    async send(text) {
      assertOpen();
      const now = Date.now();
      await setDoc(
        conv,
        {
          participants: [me, other].sort(),
          lastText: text.slice(0, 140),
          lastFrom: me,
          lastAtMs: now,
          updatedAt: serverTimestamp(),
          readAt: { [me]: now },
        },
        { merge: true }
      );
      await addDoc(collection(conv, "messages"), { from: me, text, createdAt: serverTimestamp(), createdAtMs: now });
      if (failed && !stopped) watchMessages();
    },
    async remove(m, wasLast, deletedPreview) {
      assertOpen();
      await deleteDoc(doc(conv, "messages", m.id));
      // Silinen son mesajsa listedeki önizleme de güncellensin (son mesaj zaten benim)
      if (wasLast) await updateDoc(conv, { lastText: deletedPreview, lastFrom: me }).catch(() => {});
    },
    typing() {},
    stop() {
      stopped = true;
      clearTimeout(retry);
      offConv?.();
      offMessages();
    },
  };
}
