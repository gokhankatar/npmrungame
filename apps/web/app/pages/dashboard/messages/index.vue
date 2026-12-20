<script setup lang="ts">
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAuthReady } from "~/composables/auth/useAuthReady";
import {
  refreshChatConversations,
  setChatConversationRead,
  useChatInbox,
} from "~/composables/social/useChatInbox";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import {
  CHAT_MAX_LEN,
  CHAT_SEND_COOLDOWN_MS,
  CHAT_THREAD_LIMIT,
  chatConversationId,
  normalizeChatText,
  type ChatMessage,
} from "~/utils/social/chat";
import { friendProfileLabel, friendProfilePhoto } from "~/utils/social/friendSocial";
import { messageLinks, messageParts } from "~/utils/social/messageLinks";
import store from "~/store/store";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

type Person = { uid: string; name: string; photo: string | null };
type ListRow = Person & {
  lastText: string;
  lastAtMs: number;
  unread: boolean;
  fromMe: boolean;
  isFriend: boolean;
};

const { tx, locale } = useAppLocale();
const { $firestore } = useNuxtApp();
const { waitForAuth } = useAuthReady();
const _store = store();
const route = useRoute();
const router = useRouter();
const { friends, refresh: refreshFriends } = useFriendInbox();
const { conversations } = useChatInbox();

useSeoMeta({
  title: () => `${tx("panel.messages.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const meUid = ref("");
const activeUid = ref("");
const messages = ref<ChatMessage[]>([]);
const threadLoading = ref(false);
const threadError = ref("");
const draft = ref("");
const sending = ref(false);
const sendError = ref("");
const toast = ref("");
const threadEl = ref<HTMLElement | null>(null);
const inputEl = ref<HTMLTextAreaElement | null>(null);

const extraPeople = reactive<Record<string, Person>>({});

/**
 * Arşiv / sil (bana özel): registered_users/{ben}/chat_archive/{karşıUid} = { archivedAtMs, clearedAtMs }.
 * Arşiv: o ana kadarki sohbet "Arşiv"e gider. Sil: o ana kadarki mesajlar bende gizlenir, sohbet listeden kalkar.
 * İkisinde de sonradan yeni mesaj gelirse sohbet listeye kendiliğinden döner.
 */
const archived = reactive<Record<string, number>>({});
const cleared = reactive<Record<string, number>>({});
const archiveOpen = ref(false);

async function loadArchive() {
  const fs = firestore();
  const me = meUid.value;
  if (!fs || !me) return;
  try {
    const snap = await getDocs(collection(fs, "registered_users", me, "chat_archive"));
    for (const d of snap.docs) {
      const data = d.data() as Record<string, any>;
      const v = Number(data.archivedAtMs || 0);
      if (v > 0) archived[d.id] = v;
      const c = Number(data.clearedAtMs || 0);
      if (c > 0) cleared[d.id] = c;
    }
  } catch {
    /* sessiz */
  }
}

function isCleared(uid: string, lastAtMs: number) {
  const at = cleared[uid];
  return !!at && lastAtMs <= at;
}

/** Bende silinen (clearedAtMs öncesi) mesajlar gösterilmez */
const shownMessages = computed(() => {
  const at = cleared[activeUid.value] || 0;
  return at ? messages.value.filter((m) => m.pending || m.createdAtMs > at) : messages.value;
});

function isArchived(r: { uid: string; lastAtMs: number }) {
  const at = archived[r.uid];
  return !!at && r.lastAtMs <= at;
}

const activeArchived = computed(() => {
  const c = conversations.value.find((x) => x.otherUid === activeUid.value);
  return !!c && isArchived({ uid: c.otherUid, lastAtMs: c.lastAtMs });
});

function convLastAt(uid: string) {
  return conversations.value.find((c) => c.otherUid === uid)?.lastAtMs || 0;
}

async function toggleArchive(uid = activeUid.value) {
  const fs = firestore();
  const me = meUid.value;
  const other = uid;
  if (!fs || !me || !other) return;
  const ref = doc(fs, "registered_users", me, "chat_archive", other);
  const wasArchived = isArchived({ uid: other, lastAtMs: convLastAt(other) });
  try {
    if (wasArchived) {
      delete archived[other];
      await setDoc(ref, { archivedAtMs: 0 }, { merge: true });
      flash(tx("panel.messages.unarchived"));
    } else {
      const at = Date.now();
      archived[other] = at;
      await setDoc(ref, { archivedAtMs: at }, { merge: true });
      flash(tx("panel.messages.archived"));
      if (activeUid.value === other) closeChat();
    }
  } catch {
    flash(tx("panel.messages.sendFail"));
  }
}

/** Sohbeti bende sil: geçmiş gizlenir, sohbet listeden kalkar (karşı tarafta durur) */
async function clearChat(uid = activeUid.value) {
  const fs = firestore();
  const me = meUid.value;
  if (!fs || !me || !uid) return;
  if (!window.confirm(tx("panel.messages.clearConfirm"))) return;
  const at = Math.max(Date.now(), convLastAt(uid));
  cleared[uid] = at;
  delete archived[uid];
  try {
    await setDoc(
      doc(fs, "registered_users", me, "chat_archive", uid),
      { clearedAtMs: at, archivedAtMs: 0 },
      { merge: true }
    );
    flash(tx("panel.messages.cleared"));
    if (activeUid.value === uid) closeChat();
  } catch {
    delete cleared[uid];
    flash(tx("panel.messages.sendFail"));
  }
}

/* Listede sohbet menüsü (⋮ / sağ tık) */
const rowCtx = ref<{ x: number; y: number; uid: string; archived: boolean } | null>(null);

function openRowCtx(e: MouseEvent, r: { uid: string; lastAtMs: number }, fromBtn = false) {
  let x = e.clientX;
  let y = e.clientY;
  if (fromBtn) {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    x = b.right - 180;
    y = b.bottom + 4;
  }
  closeCtx();
  rowCtx.value = {
    x: Math.max(8, Math.min(x, window.innerWidth - 188)),
    y: Math.max(8, Math.min(y, window.innerHeight - 104)),
    uid: r.uid,
    archived: isArchived(r),
  };
}

function rowArchive() {
  const uid = rowCtx.value?.uid;
  rowCtx.value = null;
  if (uid) void toggleArchive(uid);
}

function rowClear() {
  const uid = rowCtx.value?.uid;
  rowCtx.value = null;
  if (uid) void clearChat(uid);
}
let unsub: Unsubscribe | null = null;
let listTimer: ReturnType<typeof setInterval> | null = null;
let lastSendAt = 0;
const lastReadStamp: Record<string, number> = {};
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function firestore() {
  return $firestore as Firestore | undefined;
}

function flash(msg: string) {
  toast.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.value = ""), 3500);
}

async function ensurePerson(uid: string) {
  if (!uid || extraPeople[uid]) return;
  const fs = firestore();
  if (!fs) return;
  try {
    const snap = await getDoc(doc(fs, "registered_users", uid));
    const data = snap.exists() ? (snap.data() as Record<string, any>) : null;
    extraPeople[uid] = {
      uid,
      name: friendProfileLabel(data, "Oyuncu"),
      photo: friendProfilePhoto(data),
    };
  } catch {
    extraPeople[uid] = { uid, name: "Oyuncu", photo: null };
  }
}

const friendIds = computed(() => new Set(friends.value.map((f) => f.otherUid)));

function personOf(uid: string): Person {
  const f = friends.value.find((x) => x.otherUid === uid);
  if (f) return { uid, name: f.otherName, photo: f.otherPhoto };
  return extraPeople[uid] || { uid, name: "Oyuncu", photo: null };
}

/** Sohbetler (son mesaja göre) + henüz yazışılmamış arkadaşlar */
const rows = computed<ListRow[]>(() => {
  const out: ListRow[] = [];
  const seen = new Set<string>();
  for (const c of conversations.value) {
    if (isCleared(c.otherUid, c.lastAtMs)) continue;
    seen.add(c.otherUid);
    out.push({
      ...personOf(c.otherUid),
      lastText: c.lastText,
      lastAtMs: c.lastAtMs,
      unread: c.unread,
      fromMe: c.lastFrom === meUid.value,
      isFriend: friendIds.value.has(c.otherUid),
    });
  }
  const rest = friends.value
    .filter((f) => !seen.has(f.otherUid))
    .map<ListRow>((f) => ({
      uid: f.otherUid,
      name: f.otherName,
      photo: f.otherPhoto,
      lastText: "",
      lastAtMs: 0,
      unread: false,
      fromMe: false,
      isFriend: true,
    }));
  return [...out, ...rest];
});

const chatRows = computed(() => rows.value.filter((r) => r.lastAtMs > 0 && !isArchived(r)));
const archivedRows = computed(() => rows.value.filter((r) => r.lastAtMs > 0 && isArchived(r)));
const newRows = computed(() => rows.value.filter((r) => r.lastAtMs === 0));

const active = computed(() =>
  activeUid.value ? personOf(activeUid.value) : null
);
const activeIsFriend = computed(
  () => !!activeUid.value && friendIds.value.has(activeUid.value)
);

function fmtTime(ms: number) {
  if (!ms) return "";
  const d = new Date(ms);
  const now = new Date();
  const loc = locale.value === "en" ? "en-GB" : "tr-TR";
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return time;
  const date = d.toLocaleDateString(loc, { day: "2-digit", month: "short" });
  return `${date} ${time}`;
}

function fmtListTime(ms: number) {
  if (!ms) return "";
  const d = new Date(ms);
  const loc = locale.value === "en" ? "en-GB" : "tr-TR";
  if (d.toDateString() === new Date().toDateString()) {
    return d.toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString(loc, { day: "2-digit", month: "short" });
}

function scrollBottom(smooth = false) {
  nextTick(() => {
    const el = threadEl.value;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  });
}

async function markRead() {
  const fs = firestore();
  const me = meUid.value;
  const other = activeUid.value;
  if (!fs || !me || !other) return;
  const conv = conversations.value.find((c) => c.otherUid === other);
  const last = messages.value[messages.value.length - 1];
  // Okunmamış bir şey yoksa yazma (gereksiz Firestore yazımı olmasın)
  const hasIncoming = !!last && last.from !== me;
  if (!(conv?.unread || hasIncoming)) return;
  const stamp = last?.createdAtMs || conv?.lastAtMs || 0;
  if (stamp && stamp <= (lastReadStamp[other] || 0)) return;
  lastReadStamp[other] = stamp;
  setChatConversationRead(other);
  try {
    await updateDoc(doc(fs, "conversations", chatConversationId(me, other)), {
      [`readAt.${me}`]: Date.now(),
    });
  } catch {
    /* sessiz */
  }
}

/** Karşı tarafın "okundu" zamanı (ms) — gönderdiklerimin okunup okunmadığını gösterir */
const peerReadAt = ref(0);
let unsubConv: Unsubscribe | null = null;
let convRetry: ReturnType<typeof setTimeout> | null = null;

function stopConvWatch() {
  if (unsubConv) {
    unsubConv();
    unsubConv = null;
  }
  if (convRetry) {
    clearTimeout(convRetry);
    convRetry = null;
  }
}

/** Konuşma belgesi ilk mesajdan sonra oluşur; yoksa kural reddeder → kısa aralıkla yeniden dene */
function startConvWatch() {
  if (unsubConv) return;
  const fs = firestore();
  const me = meUid.value;
  const other = activeUid.value;
  if (!fs || !me || !other) return;
  const cid = chatConversationId(me, other);
  unsubConv = onSnapshot(
    doc(fs, "conversations", cid),
    (snap) => {
      const ra = (snap.data() as Record<string, any> | undefined)?.readAt;
      const v = Number(ra?.[other] || 0);
      peerReadAt.value = Number.isFinite(v) ? v : 0;
    },
    () => {
      if (unsubConv) {
        unsubConv();
        unsubConv = null;
      }
      if (convRetry) clearTimeout(convRetry);
      convRetry = setTimeout(() => {
        convRetry = null;
        if (activeUid.value === other && messages.value.length) startConvWatch();
      }, 2500);
    }
  );
}

function isSeen(m: ChatMessage) {
  return m.from === meUid.value && !m.pending && m.createdAtMs <= peerReadAt.value;
}

function stopThread() {
  stopConvWatch();
  peerReadAt.value = 0;
  if (unsub) {
    unsub();
    unsub = null;
  }
}

function startThread() {
  stopThread();
  messages.value = [];
  threadError.value = "";
  const fs = firestore();
  const me = meUid.value;
  const other = activeUid.value;
  if (!fs || !me || !other) return;
  threadLoading.value = true;
  const cid = chatConversationId(me, other);
  const q = query(
    collection(fs, "conversations", cid, "messages"),
    orderBy("createdAtMs", "desc"),
    limit(CHAT_THREAD_LIMIT)
  );
  unsub = onSnapshot(
    q,
    (snap) => {
      const list: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data({ serverTimestamps: "estimate" }) as Record<string, any>;
        return {
          id: d.id,
          from: String(data.from || ""),
          text: String(data.text || ""),
          createdAtMs: Number(data.createdAtMs || 0),
          pending: d.metadata.hasPendingWrites,
        };
      });
      list.reverse();
      const grew = list.length > messages.value.length;
      messages.value = list;
      threadLoading.value = false;
      if (grew) scrollBottom(messages.value.length > 1);
      if (list.length) startConvWatch();
      const last = list[list.length - 1];
      if (last && last.from !== me) void markRead();
    },
    (err) => {
      threadLoading.value = false;
      threadError.value = tx("panel.messages.loadFail");
      // permission-denied → Firestore kuralları (conversations) henüz yayınlanmamış olabilir
      console.warn("[messages] thread listen failed:", (err as any)?.code, err?.message);
    }
  );
}

function openChat(uid: string) {
  if (uid === activeUid.value) return;
  activeUid.value = uid;
  sendError.value = "";
  draft.value = "";
  void router.replace({ query: { ...route.query, with: uid } });
}

function closeChat() {
  activeUid.value = "";
  void router.replace({ query: {} });
}

watch(activeUid, (uid) => {
  if (!uid) {
    stopThread();
    messages.value = [];
    return;
  }
  void ensurePerson(uid);
  startThread();
  void markRead();
  nextTick(() => inputEl.value?.focus());
});

watch(
  () => route.query.with,
  (w) => {
    const uid = String(w || "").trim();
    if (uid && uid !== activeUid.value && uid !== meUid.value) {
      activeUid.value = uid;
    }
  }
);

async function send() {
  const fs = firestore();
  const me = meUid.value;
  const other = activeUid.value;
  if (!fs || !me || !other || sending.value) return;
  const text = normalizeChatText(draft.value);
  if (!text) return;
  if (text.length > CHAT_MAX_LEN) {
    sendError.value = tx("panel.messages.tooLong");
    return;
  }
  if (!activeIsFriend.value) {
    sendError.value = tx("panel.messages.onlyFriends");
    return;
  }
  const now = Date.now();
  if (now - lastSendAt < CHAT_SEND_COOLDOWN_MS) return;
  lastSendAt = now;

  sending.value = true;
  sendError.value = "";
  const cid = chatConversationId(me, other);
  const wasEmpty = messages.value.length === 0;
  try {
    await setDoc(
      doc(fs, "conversations", cid),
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
    await addDoc(collection(fs, "conversations", cid, "messages"), {
      from: me,
      text,
      createdAt: serverTimestamp(),
      createdAtMs: now,
    });
    draft.value = "";
    autoGrow();
    void refreshChatConversations(fs, me);
    if (wasEmpty && threadError.value) startThread();
    scrollBottom(true);
  } catch {
    sendError.value = tx("panel.messages.sendFail");
  } finally {
    sending.value = false;
    nextTick(() => inputEl.value?.focus());
  }
}

/* ── Emoji seçici (bağımlılık yok) ── */
const EMOJI_GROUPS = [
  {
    id: "recent",
    icon: "🕘",
    label: tt("Son kullanılan"),
    list: [] as string[],
  },
  {
    id: "faces",
    icon: "😀",
    label: tt("Yüzler"),
    list: [
      "😀", "😄", "😁", "😆", "😅", "😂", "🤣", "😊", "😇", "🙂", "😉", "😍",
      "🥰", "😘", "😋", "😎", "🤩", "🥳", "😏", "😌", "🤔", "🫡", "😐", "🙄",
      "😴", "😮", "😱", "😭", "😢", "😤", "😡", "🤬", "🥲", "🤯", "🥵", "🥶",
      "🤗", "🤝", "🙏", "😈", "💀", "👻", "🤡", "🤖",
    ],
  },
  {
    id: "games",
    icon: "🎮",
    label: tt("Oyun"),
    list: [
      "🎮", "🕹️", "👾", "🎯", "🏆", "🥇", "🥈", "🥉", "🎲", "♟️", "🧩", "🎧",
      "🔥", "💥", "⚡", "⭐", "🌟", "✨", "💎", "👑", "⚔️", "🗡️", "🛡️", "🏹",
      "💣", "🚀", "🏎️", "⚽", "🏀", "🥊", "🧟", "🐉", "🦸", "🧙", "🎬", "📺",
      "🖥️", "💻", "📱", "🔊", "🍿", "🍕", "☕", "🍺",
    ],
  },
  {
    id: "hands",
    icon: "👍",
    label: "Eller & kalpler",
    list: [
      "👍", "👎", "👏", "🙌", "🤝", "💪", "👌", "✌️", "🤞", "🤟", "🤘", "👊",
      "✊", "🫶", "👋", "🤙", "☝️", "👀", "🧠", "❤️", "🧡", "💛", "💚", "💙",
      "💜", "🖤", "🤍", "💔", "💯", "✅", "❌", "❗", "❓", "🎉", "🎊", "🎁",
    ],
  },
];

const EMOJI_RECENT_KEY = "npmrungame.chat.emoji";
const emojiOpen = ref(false);
const emojiTab = ref(1);
const emojiRoot = ref<HTMLElement | null>(null);
const emojiRecent = ref<string[]>([]);

const emojiList = computed(() =>
  emojiTab.value === 0
    ? emojiRecent.value
    : EMOJI_GROUPS[emojiTab.value]?.list || []
);

function loadEmojiRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(EMOJI_RECENT_KEY) || "[]");
    emojiRecent.value = Array.isArray(raw) ? raw.slice(0, 24) : [];
  } catch {
    emojiRecent.value = [];
  }
  if (emojiRecent.value.length) emojiTab.value = 0;
}

const helloSuggestions = computed(() => [
  tx("panel.messages.helloS1"),
  tx("panel.messages.helloS2"),
  tx("panel.messages.helloS3"),
]);

/** Öneriyi yalnızca yazı alanına koyar; göndermez */
function useSuggestion(s: string) {
  draft.value = s.slice(0, CHAT_MAX_LEN);
  nextTick(() => inputEl.value?.focus());
}

function insertEmoji(e: string) {
  const el = inputEl.value;
  const start = el?.selectionStart ?? draft.value.length;
  const end = el?.selectionEnd ?? draft.value.length;
  const next = draft.value.slice(0, start) + e + draft.value.slice(end);
  if (next.length > CHAT_MAX_LEN) return;
  draft.value = next;
  emojiRecent.value = [e, ...emojiRecent.value.filter((x) => x !== e)].slice(0, 24);
  try {
    localStorage.setItem(EMOJI_RECENT_KEY, JSON.stringify(emojiRecent.value));
  } catch {
    /* ignore */
  }
  nextTick(() => {
    el?.focus();
    const pos = start + e.length;
    el?.setSelectionRange(pos, pos);
    autoGrow();
  });
}

/* ── Sağ tık menüsü (Kopyala / Sil) ── */
const ctx = ref<{ x: number; y: number; m: ChatMessage } | null>(null);
const CTX_W = 168;
const CTX_H = 96;

function openCtx(e: MouseEvent, m: ChatMessage) {
  if (m.pending) return;
  const x = Math.min(e.clientX, window.innerWidth - CTX_W - 8);
  const y = Math.min(e.clientY, window.innerHeight - CTX_H - 8);
  ctx.value = { x: Math.max(8, x), y: Math.max(8, y), m };
}

/** ⋮ butonu: menüyü butonun altında aç (dokunmatikte sağ tık yok) */
function openCtxBtn(e: MouseEvent, m: ChatMessage) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  openCtx({ clientX: r.left, clientY: r.bottom + 4 } as MouseEvent, m);
}

function closeCtx() {
  ctx.value = null;
}

async function ctxCopy() {
  const m = ctx.value?.m;
  closeCtx();
  if (!m) return;
  try {
    await navigator.clipboard.writeText(m.text);
    flash(tx("panel.messages.copied"));
  } catch {
    flash(tx("panel.messages.sendFail"));
  }
}

function ctxDelete() {
  const m = ctx.value?.m;
  closeCtx();
  if (m) void deleteMine(m);
}

function onDocClick(ev: MouseEvent) {
  if (ctx.value) closeCtx();
  rowCtx.value = null;
  if (!emojiOpen.value) return;
  if (!emojiRoot.value?.contains(ev.target as Node)) emojiOpen.value = false;
}

function onDocKey(ev: KeyboardEvent) {
  if (ev.key === "Escape") {
    emojiOpen.value = false;
    closeCtx();
    rowCtx.value = null;
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    void send();
  }
}

function autoGrow() {
  nextTick(() => {
    const el = inputEl.value;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  });
}

async function deleteMine(m: ChatMessage) {
  const fs = firestore();
  const me = meUid.value;
  if (!fs || !me || m.from !== me) return;
  if (!window.confirm(tx("panel.messages.deleteConfirm"))) return;
  const cid = chatConversationId(me, activeUid.value);
  const wasLast = messages.value[messages.value.length - 1]?.id === m.id;
  try {
    await deleteDoc(doc(fs, "conversations", cid, "messages", m.id));
    // Silinen son mesajsa listedeki önizleme de güncellensin (son mesaj zaten benim)
    if (wasLast) {
      await updateDoc(doc(fs, "conversations", cid), {
        lastText: tx("panel.messages.deletedPreview"),
        lastFrom: me,
      }).catch(() => {});
      void refreshChatConversations(fs, me);
    }
    flash(tx("panel.messages.deleted"));
  } catch {
    flash(tx("panel.messages.sendFail"));
  }
}

async function reportChat() {
  const fs = firestore();
  const me = meUid.value;
  const other = activeUid.value;
  if (!fs || !me || !other) return;
  if (!window.confirm(tx("panel.messages.reportConfirm"))) return;
  const p = personOf(other);
  const recent = messages.value
    .slice(-15)
    .map(
      (m) =>
        `[${new Date(m.createdAtMs).toISOString()}] ${m.from === me ? tt("Şikayet eden") : p.name}: ${m.text}`
    )
    .join("\n");
  try {
    await addDoc(collection(fs, "support_tickets"), {
      uid: me,
      displayName: friendProfileLabel(_store.user as any, "Oyuncu"),
      email: String(_store.user?.email || ""),
      text: `[Mesaj şikayeti] Şikayet edilen: ${p.name} (${other})\n\nSon mesajlar:\n${recent || "(mesaj yok)"}`,
      category: "other",
      status: "new",
      ownerNote: "",
      kind: "message_report",
      reportedUid: other,
      conversationId: chatConversationId(me, other),
      createdAt: serverTimestamp(),
    });
    flash(tx("panel.messages.reportDone"));
  } catch {
    flash(tx("panel.messages.sendFail"));
  }
}

async function pollList() {
  const fs = firestore();
  const me = meUid.value;
  if (!fs || !me || document.hidden) return;
  await refreshChatConversations(fs, me);
  for (const c of conversations.value) void ensurePerson(c.otherUid);
}

onMounted(async () => {
  meUid.value =
    String(_store.user?.uid || "").trim() || (await waitForAuth()) || "";
  await refreshFriends();
  await Promise.all([pollList(), loadArchive()]);
  const w = String(route.query.with || "").trim();
  if (w && w !== meUid.value) activeUid.value = w;
  listTimer = setInterval(() => void pollList(), 7000);
  loadEmojiRecent();
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onDocKey);
});

onUnmounted(() => {
  document.removeEventListener("click", onDocClick);
  document.removeEventListener("keydown", onDocKey);
  stopThread();
  if (listTimer) clearInterval(listTimer);
  if (toastTimer) clearTimeout(toastTimer);
});
</script>

<template>
  <div class="msg" :class="{ 'msg--thread': !!activeUid }">
    <header class="msg__head">
      <PanelPageTitle :text="tx('panel.messages.title')" />
    </header>

    <div class="msg__shell">
      <!-- Sol: sohbet listesi -->
      <aside class="msg__list" :aria-label="tx('panel.messages.chats')">
        <div v-if="!rows.length" class="msg__empty">
          <v-icon icon="mdi-account-group-outline" size="38" />
          <strong>{{ tx("panel.messages.empty") }}</strong>
          <p>{{ tx("panel.messages.emptyLead") }}</p>
          <NuxtLink to="/kesfet" class="msg__btn msg__btn--ok">
            <v-icon icon="mdi-compass-outline" size="16" />
            {{ tx("panel.friends.toDiscover") }}
          </NuxtLink>
        </div>

        <template v-else>
          <p v-if="chatRows.length" class="msg__list-h">
            {{ tx("panel.messages.chats") }}
          </p>
          <div
            v-for="r in chatRows"
            :key="r.uid"
            class="msg__row-wrap"
            @contextmenu.prevent="openRowCtx($event, r)"
          >
          <button
            type="button"
            class="msg__row"
            :class="{
              'msg__row--active': r.uid === activeUid,
              'msg__row--unread': r.unread,
            }"
            @click="openChat(r.uid)"
          >
            <img v-if="r.photo" :src="r.photo" alt="" class="msg__av" />
            <span v-else class="msg__av msg__av--fb">{{ r.name.slice(0, 1) }}</span>
            <span class="msg__row-main">
              <span class="msg__row-top">
                <strong>{{ r.name }}</strong>
                <time>{{ fmtListTime(r.lastAtMs) }}</time>
              </span>
              <span class="msg__row-last">
                <template v-if="r.fromMe">{{ tt("Sen:") }} </template>{{ r.lastText }}
              </span>
            </span>
            <span v-if="r.unread" class="msg__dot" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="msg__row-more"
            :aria-label="tx('panel.messages.more')"
            :title="tx('panel.messages.more')"
            @click.stop="openRowCtx($event, r, true)"
          >
            <v-icon icon="mdi-dots-vertical" size="18" />
          </button>
          </div>

          <p v-if="newRows.length" class="msg__list-h">
            {{ tx("panel.messages.friendsStart") }}
          </p>
          <button
            v-for="r in newRows"
            :key="r.uid"
            type="button"
            class="msg__row"
            :class="{ 'msg__row--active': r.uid === activeUid }"
            @click="openChat(r.uid)"
          >
            <img v-if="r.photo" :src="r.photo" alt="" class="msg__av" />
            <span v-else class="msg__av msg__av--fb">{{ r.name.slice(0, 1) }}</span>
            <span class="msg__row-main">
              <span class="msg__row-top">
                <strong>{{ r.name }}</strong>
              </span>
              <span class="msg__row-last msg__row-last--hint">
                {{ tx("panel.messages.write") }}…
              </span>
            </span>
          </button>

          <template v-if="archivedRows.length">
            <button
              type="button"
              class="msg__arch-toggle"
              :aria-expanded="archiveOpen"
              @click="archiveOpen = !archiveOpen"
            >
              <v-icon icon="mdi-archive-outline" size="16" />
              {{ tx("panel.messages.archive") }} ({{ archivedRows.length }})
              <v-icon :icon="archiveOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" class="msg__arch-chev" />
            </button>
            <template v-if="archiveOpen">
              <div
                v-for="r in archivedRows"
                :key="r.uid"
                class="msg__row-wrap"
                @contextmenu.prevent="openRowCtx($event, r)"
              >
              <button
                type="button"
                class="msg__row msg__row--arch"
                :class="{ 'msg__row--active': r.uid === activeUid }"
                @click="openChat(r.uid)"
              >
                <img v-if="r.photo" :src="r.photo" alt="" class="msg__av" />
                <span v-else class="msg__av msg__av--fb">{{ r.name.slice(0, 1) }}</span>
                <span class="msg__row-main">
                  <span class="msg__row-top">
                    <strong>{{ r.name }}</strong>
                    <time>{{ fmtListTime(r.lastAtMs) }}</time>
                  </span>
                  <span class="msg__row-last">
                    <template v-if="r.fromMe">{{ tt("Sen:") }} </template>{{ r.lastText }}
                  </span>
                </span>
              </button>
              <button
                type="button"
                class="msg__row-more"
                :aria-label="tx('panel.messages.more')"
                :title="tx('panel.messages.more')"
                @click.stop="openRowCtx($event, r, true)"
              >
                <v-icon icon="mdi-dots-vertical" size="18" />
              </button>
              </div>
            </template>
          </template>
        </template>
      </aside>

      <!-- Sağ: sohbet -->
      <section class="msg__thread" :aria-live="activeUid ? 'polite' : undefined">
        <div v-if="!active" class="msg__pick">
          <v-icon icon="mdi-message-text-outline" size="44" />
          <strong>{{ tx("panel.messages.pick") }}</strong>
          <p>{{ tx("panel.messages.pickLead") }}</p>
        </div>

        <template v-else>
          <div class="msg__thread-head">
            <button
              type="button"
              class="msg__back"
              :aria-label="tx('panel.messages.back')"
              @click="closeChat"
            >
              <v-icon icon="mdi-arrow-left" size="20" />
            </button>
            <NuxtLink :to="`/oyuncu/${active.uid}`" class="msg__who">
              <img v-if="active.photo" :src="active.photo" alt="" class="msg__av" />
              <span v-else class="msg__av msg__av--fb">{{ active.name.slice(0, 1) }}</span>
              <strong>{{ active.name }}</strong>
            </NuxtLink>
            <div class="msg__head-actions">
              <NuxtLink
                :to="`/oyuncu/${active.uid}`"
                class="msg__icon-btn"
                :title="tx('panel.messages.profile')"
                :aria-label="tx('panel.messages.profile')"
              >
                <v-icon icon="mdi-account-outline" size="18" />
              </NuxtLink>
              <button
                v-if="shownMessages.length"
                type="button"
                class="msg__icon-btn"
                :title="activeArchived ? tx('panel.messages.unarchive') : tx('panel.messages.archiveChat')"
                :aria-label="activeArchived ? tx('panel.messages.unarchive') : tx('panel.messages.archiveChat')"
                @click="toggleArchive()"
              >
                <v-icon :icon="activeArchived ? 'mdi-archive-arrow-up-outline' : 'mdi-archive-arrow-down-outline'" size="18" />
              </button>
              <button
                v-if="shownMessages.length"
                type="button"
                class="msg__icon-btn msg__icon-btn--warn"
                :title="tx('panel.messages.clearChat')"
                :aria-label="tx('panel.messages.clearChat')"
                @click="clearChat()"
              >
                <v-icon icon="mdi-trash-can-outline" size="18" />
              </button>
              <button
                type="button"
                class="msg__icon-btn msg__icon-btn--warn"
                :title="tx('panel.messages.report')"
                :aria-label="tx('panel.messages.report')"
                @click="reportChat"
              >
                <v-icon icon="mdi-flag-outline" size="18" />
              </button>
            </div>
          </div>

          <div ref="threadEl" class="msg__scroll">
            <div v-if="threadLoading" class="msg__state">
              <v-progress-circular indeterminate size="22" width="2" color="success" />
            </div>
            <p v-else-if="threadError" class="msg__state msg__state--err">
              {{ threadError }}
            </p>
            <div v-else-if="!shownMessages.length" class="msg__hello">
              <div class="msg__hello-av" aria-hidden="true">
                <img v-if="active.photo" :src="active.photo" alt="" />
                <span v-else>{{ active.name.slice(0, 1) }}</span>
                <em class="msg__hello-wave">👋</em>
              </div>
              <strong class="msg__hello-title">
                {{ tx("panel.messages.helloTitle").replace("{name}", active.name) }}
              </strong>
              <p class="msg__hello-lead">{{ tx("panel.messages.helloLead") }}</p>
              <div class="msg__hello-chips">
                <button
                  v-for="s in helloSuggestions"
                  :key="s"
                  type="button"
                  class="msg__hello-chip"
                  @click="useSuggestion(s)"
                >
                  {{ s }}
                </button>
              </div>
            </div>
            <ul v-else class="msg__bubbles">
              <li
                v-for="m in shownMessages"
                :key="m.id"
                class="msg__bubble"
                :class="{
                  'msg__bubble--me': m.from === meUid,
                  'msg__bubble--pending': m.pending,
                }"
                @contextmenu.prevent="openCtx($event, m)"
              >
                <button
                  v-if="!m.pending"
                  type="button"
                  class="msg__more"
                  :aria-label="tx('panel.messages.more')"
                  :title="tx('panel.messages.more')"
                  @click.stop="openCtxBtn($event, m)"
                >
                  <v-icon icon="mdi-dots-vertical" size="16" />
                </button>
                <p><template v-for="(part, i) in messageParts(m.text)" :key="i"><a v-if="part.href" :href="part.href" target="_blank" rel="noopener noreferrer nofollow">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
                <a
                  v-for="link in messageLinks(m.text)"
                  :key="link.href"
                  class="msg__go"
                  :href="link.href"
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                >
                  <v-icon icon="mdi-open-in-new" size="16" />
                  <span>{{ tx("panel.messages.openLink") }}</span>
                  <small>{{ link.host }}</small>
                </a>
                <span class="msg__meta">
                  <time>{{ fmtTime(m.createdAtMs) }}</time>
                  <span
                    v-if="m.from === meUid"
                    class="msg__tick"
                    :class="{ 'msg__tick--seen': isSeen(m) }"
                    :title="
                      m.pending
                        ? tx('panel.messages.sending')
                        : isSeen(m)
                          ? tx('panel.messages.seen')
                          : tx('panel.messages.delivered')
                    "
                  >
                    <v-icon
                      :icon="
                        m.pending
                          ? 'mdi-clock-outline'
                          : isSeen(m)
                            ? 'mdi-check-all'
                            : 'mdi-check'
                      "
                      size="15"
                    />
                  </span>
                </span>
              </li>
            </ul>
          </div>

          <div
            v-if="ctx"
            class="msg__ctx"
            role="menu"
            :style="{ left: `${ctx.x}px`, top: `${ctx.y}px` }"
            @click.stop
            @contextmenu.prevent
          >
            <button type="button" role="menuitem" class="msg__ctx-item" @click="ctxCopy">
              <v-icon icon="mdi-content-copy" size="16" />
              {{ tx("panel.messages.copy") }}
            </button>
            <button
              v-if="ctx.m.from === meUid"
              type="button"
              role="menuitem"
              class="msg__ctx-item msg__ctx-item--danger"
              @click="ctxDelete"
            >
              <v-icon icon="mdi-trash-can-outline" size="16" />
              {{ tx("panel.messages.deleteMine") }}
            </button>
          </div>

          <p v-if="!activeIsFriend" class="msg__notice">
            {{ tx("panel.messages.onlyFriends") }}
          </p>
          <form v-else class="msg__composer" @submit.prevent="send">
            <div ref="emojiRoot" class="msg__emoji">
              <button
                type="button"
                class="msg__emoji-btn"
                :class="{ 'msg__emoji-btn--on': emojiOpen }"
                :aria-label="tx('panel.messages.emoji')"
                :title="tx('panel.messages.emoji')"
                :aria-expanded="emojiOpen"
                @click="emojiOpen = !emojiOpen"
              >
                <v-icon icon="mdi-emoticon-happy-outline" size="20" />
              </button>
              <div v-if="emojiOpen" class="msg__emoji-pop" role="dialog">
                <div class="msg__emoji-tabs" role="tablist">
                  <button
                    v-for="(g, i) in EMOJI_GROUPS"
                    :key="g.id"
                    type="button"
                    role="tab"
                    class="msg__emoji-tab"
                    :class="{ 'msg__emoji-tab--on': emojiTab === i }"
                    :aria-selected="emojiTab === i"
                    :title="g.label"
                    @click="emojiTab = i"
                  >
                    {{ g.icon }}
                  </button>
                </div>
                <div class="msg__emoji-grid">
                  <button
                    v-for="e in emojiList"
                    :key="e"
                    type="button"
                    class="msg__emoji-item"
                    @click="insertEmoji(e)"
                  >
                    {{ e }}
                  </button>
                </div>
              </div>
            </div>
            <textarea
              ref="inputEl"
              v-model="draft"
              rows="1"
              class="msg__input"
              :placeholder="tx('panel.messages.placeholder')"
              :maxlength="CHAT_MAX_LEN"
              @keydown="onKeydown"
              @input="autoGrow"
            />
            <button
              type="submit"
              class="msg__send"
              :disabled="sending || !draft.trim()"
              :aria-label="tx('panel.messages.send')"
              :title="tx('panel.messages.send')"
            >
              <v-icon icon="mdi-send" size="18" />
            </button>
          </form>
          <p v-if="sendError" class="msg__send-err" role="alert">{{ sendError }}</p>
          <p v-else-if="activeIsFriend" class="msg__privacy">
            {{ tx("panel.messages.privacy") }}
          </p>
        </template>
      </section>
    </div>

    <div
      v-if="rowCtx"
      class="msg__ctx"
      role="menu"
      :style="{ left: `${rowCtx.x}px`, top: `${rowCtx.y}px` }"
      @click.stop
      @contextmenu.prevent
    >
      <button type="button" role="menuitem" class="msg__ctx-item" @click="rowArchive">
        <v-icon :icon="rowCtx.archived ? 'mdi-archive-arrow-up-outline' : 'mdi-archive-arrow-down-outline'" size="16" />
        {{ rowCtx.archived ? tx("panel.messages.unarchive") : tx("panel.messages.archiveChat") }}
      </button>
      <button type="button" role="menuitem" class="msg__ctx-item msg__ctx-item--danger" @click="rowClear">
        <v-icon icon="mdi-trash-can-outline" size="16" />
        {{ tx("panel.messages.clearChat") }}
      </button>
    </div>

    <p v-if="toast" class="msg__toast" role="status">{{ toast }}</p>
  </div>
</template>

<style scoped>
.msg {
  max-width: max(64rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.35rem 0.25rem 1.5rem;
}

.msg__head {
  margin-bottom: 1rem;
}

.msg__shell {
  display: grid;
  grid-template-columns: 19rem minmax(0, 1fr);
  height: clamp(30rem, calc(100dvh - 11rem), 52rem);
  border-radius: 1.05rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  overflow: hidden;
}

/* ---- liste ---- */
.msg__list {
  min-height: 0;
  overflow-y: auto;
  padding: 0.55rem;
  border-right: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.msg__list-h {
  margin: 0.55rem 0.5rem 0.25rem;
  font-size: 0.7rem;
  font-weight: 850;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}

.msg__row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  width: 100%;
  padding: 0.6rem 0.6rem;
  border: 0;
  border-radius: 0.8rem;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  text-align: left;
  cursor: pointer;
}

.msg__row:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 6%, transparent);
}

.msg__row--active,
.msg__row--active:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 13%, transparent);
}

.msg__av {
  flex: 0 0 auto;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 50%;
  object-fit: cover;
}

.msg__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 18%, color-mix(in srgb, #0c1220 var(--dk), #fff));
  color: var(--panel-accent, #69f0ae);
  font-weight: 850;
  text-transform: uppercase;
}

.msg__row-main {
  flex: 1 1 auto;
  min-width: 0;
  display: grid;
  gap: 0.1rem;
}

.msg__row-top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.msg__row-top strong {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.9rem;
  font-weight: 800;
}

.msg__row-top time {
  flex: 0 0 auto;
  font-size: 0.68rem;
  color: var(--panel-muted, #94a3b8);
}

.msg__row-last {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.8rem;
  color: var(--panel-muted, #94a3b8);
}

.msg__row-last--hint {
  font-style: italic;
  opacity: 0.8;
}

.msg__row--unread .msg__row-top strong,
.msg__row--unread .msg__row-last {
  color: var(--panel-text, #e8eef7);
  font-weight: 800;
}

.msg__dot {
  flex: 0 0 auto;
  width: 0.6rem;
  height: 0.6rem;
  border-radius: 50%;
  background: var(--panel-accent, #69f0ae);
}

.msg__empty,
.msg__pick {
  display: grid;
  place-items: center;
  align-content: center;
  gap: 0.35rem;
  padding: 1.5rem 1rem;
  text-align: center;
  color: var(--panel-muted, #94a3b8);
}

.msg__pick {
  height: 100%;
}

.msg__empty strong,
.msg__pick strong {
  color: var(--panel-text, #e8eef7);
}

.msg__empty p,
.msg__pick p {
  margin: 0;
  max-width: 18rem;
  font-size: 0.85rem;
  line-height: 1.45;
}

/* ---- sohbet ---- */
.msg__thread {
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.msg__thread-head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.6rem 0.85rem;
  border-bottom: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
}

.msg__back {
  display: none;
  width: 2.1rem;
  height: 2.1rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0.6rem;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  cursor: pointer;
}

.msg__who {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  min-width: 0;
  flex: 1 1 auto;
  color: var(--panel-text, #e8eef7);
  text-decoration: none;
}

.msg__who strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 850;
}

.msg__head-actions {
  display: flex;
  gap: 0.35rem;
}

.msg__icon-btn {
  display: inline-flex;
  width: 2.1rem;
  height: 2.1rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.12));
  border-radius: 0.6rem;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  cursor: pointer;
  text-decoration: none;
}

.msg__icon-btn:hover {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
}

.msg__icon-btn--warn:hover {
  color: color-mix(in oklab, #fb7185 var(--ck), #ab2443);
  border-color: rgb(251 113 133 / 0.5);
}

.msg__scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 0.85rem;
}

.msg__state {
  display: grid;
  place-items: center;
  height: 100%;
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  text-align: center;
}

.msg__state--err {
  color: color-mix(in oklab, #fb7185 var(--ck), #ab2443);
}

/* Boş sohbet */
.msg__hello {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-height: 100%;
  padding: 1.5rem 1rem;
  text-align: center;
  background:
    radial-gradient(
      60% 55% at 50% 38%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent),
      transparent 70%
    );
}
.msg__hello-av {
  position: relative;
  width: 84px;
  height: 84px;
  margin-bottom: 0.35rem;
  border-radius: 50%;
  padding: 3px;
  background: linear-gradient(
    135deg,
    var(--panel-accent, #69f0ae),
    color-mix(in srgb, var(--panel-accent, #69f0ae) 20%, #6366f1)
  );
  box-shadow: 0 0 0 6px color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
    0 10px 30px rgb(0 0 0 / calc(0.25 * var(--sh)));
}
.msg__hello-av img,
.msg__hello-av > span {
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
  background: var(--panel-card, #0c1220);
  font-size: 1.8rem;
  font-weight: 800;
  color: var(--panel-accent, #69f0ae);
}
.msg__hello-wave {
  position: absolute;
  right: -10px;
  bottom: -6px;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border-radius: 50%;
  font-style: normal;
  font-size: 1.2rem;
  background: var(--panel-card, #0c1220);
  border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.25));
  transform-origin: 70% 70%;
  animation: msg-wave 2.4s ease-in-out infinite;
}
@keyframes msg-wave {
  0%, 60%, 100% { transform: rotate(0); }
  10%, 30% { transform: rotate(16deg); }
  20%, 40% { transform: rotate(-10deg); }
  50% { transform: rotate(8deg); }
}
.msg__hello-title {
  font-size: 1.05rem;
  color: var(--panel-text, #e8eef7);
}
.msg__hello-lead {
  margin: 0;
  max-width: 19rem;
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--panel-muted, #94a3b8);
}
.msg__hello-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.45rem;
  margin-top: 0.5rem;
}
.msg__hello-chip {
  padding: 0.42rem 0.85rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    background 0.15s ease;
}
.msg__hello-chip:hover {
  transform: translateY(-1px);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 18%, transparent);
}
@media (prefers-reduced-motion: reduce) {
  .msg__hello-wave { animation: none; }
}

.msg__bubbles {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.msg__bubble {
  align-self: flex-start;
  max-width: min(32rem, 82%);
  padding: 0.5rem 0.75rem 0.35rem;
  border-radius: 1rem 1rem 1rem 0.3rem;
  background: color-mix(in srgb, var(--panel-text, #e8eef7) 8%, var(--panel-card, #0c1220));
  border: 1px solid color-mix(in srgb, var(--panel-text, #e8eef7) 10%, transparent);
  color: var(--panel-text, #e8eef7);
}

.msg__bubble--me {
  align-self: flex-end;
  border-radius: 1rem 1rem 0.3rem 1rem;
  border-color: transparent;
  background: linear-gradient(135deg, #0f9d7a 0%, #0b7a8f 100%);
  color: #fff;
  box-shadow: 0 4px 14px rgb(11 122 143 / 0.28);
}

.msg__bubble--me .msg__meta time {
  color: rgb(var(--ink) / calc(0.72 + var(--ia)));
}

.msg__tick {
  display: inline-flex;
  color: rgb(var(--ink) / calc(0.6 + var(--ia)));
  line-height: 1;
}

.msg__tick--seen {
  color: color-mix(in oklab, #7dd3fc var(--ck), #056a8c);
}

.msg__bubble {
  position: relative;
}

.msg__more {
  position: absolute;
  top: 50%;
  right: calc(100% + 0.3rem);
  transform: translateY(-50%);
  display: inline-grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-text, #e8eef7) 14%, transparent);
  background: var(--panel-card, #0c1220);
  color: var(--panel-muted, #94a3b8);
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.msg__bubble:not(.msg__bubble--me) .msg__more {
  right: auto;
  left: calc(100% + 0.3rem);
}

.msg__bubble:hover .msg__more,
.msg__more:focus-visible {
  opacity: 1;
}

.msg__more:hover {
  color: var(--panel-text, #e8eef7);
}

@media (hover: none) {
  .msg__more {
    opacity: 0.75;
  }
}

.msg__row-wrap {
  position: relative;
}

.msg__row-more {
  position: absolute;
  top: 50%;
  right: 0.35rem;
  transform: translateY(-50%);
  display: inline-grid;
  place-items: center;
  width: 1.9rem;
  height: 1.9rem;
  border: 0;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-card, #0c1220) 85%, transparent);
  color: var(--panel-muted, #94a3b8);
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.msg__row-wrap:hover .msg__row-more,
.msg__row-more:focus-visible {
  opacity: 1;
}

.msg__row-more:hover {
  color: var(--panel-text, #e8eef7);
}

@media (hover: none) {
  .msg__row-more {
    opacity: 0.7;
  }
}

.msg__arch-toggle {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  width: calc(100% - 0.5rem);
  margin: 0.7rem 0.25rem 0.25rem;
  padding: 0.5rem 0.6rem;
  border-radius: 0.7rem;
  border: 1px dashed color-mix(in srgb, var(--panel-text, #e8eef7) 16%, transparent);
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
}

.msg__arch-toggle:hover {
  color: var(--panel-text, #e8eef7);
}

.msg__arch-chev {
  margin-left: auto;
}

.msg__row--arch {
  opacity: 0.8;
}

.msg__bubble--pending {
  opacity: 0.65;
}

.msg__bubble p a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.msg__go {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: fit-content;
  max-width: 100%;
  min-height: 2.25rem;
  margin-top: 0.45rem;
  padding: 0.35rem 0.75rem;
  border-radius: 0.65rem;
  background: rgb(148 163 184 / 0.2);
  color: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  text-decoration: none;
  transition: background 0.15s ease;
}
.msg__go:hover {
  background: rgb(148 163 184 / 0.34);
}
.msg__bubble--me .msg__go {
  background: rgb(var(--ink) / 0.18);
}
.msg__bubble--me .msg__go:hover {
  background: rgb(var(--ink) / 0.3);
}
.msg__go span {
  flex: none;
}
.msg__go small {
  overflow: hidden;
  min-width: 0;
  font-size: 0.76rem;
  font-weight: 500;
  opacity: 0.85;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.msg__go:focus-visible,
.msg__bubble p a:focus-visible {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.msg__bubble p {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.42;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg__meta {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.35rem;
  margin-top: 0.15rem;
}

/* saat solda; tik / sil butonu sağa */
.msg__meta time {
  margin-right: auto;
  padding-right: 0.6rem;
}

.msg__meta time {
  font-size: 0.64rem;
  color: var(--panel-muted, #94a3b8);
}

.msg__ctx {
  position: fixed;
  z-index: 200;
  display: flex;
  flex-direction: column;
  min-width: 10.5rem;
  padding: 0.3rem;
  border-radius: 0.75rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.12));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #e8eef7);
  box-shadow: 0 12px 32px rgb(0 0 0 / calc(0.35 * var(--sh)));
}

.msg__ctx-item {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.5rem 0.65rem;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.85rem;
  text-align: left;
  cursor: pointer;
}

.msg__ctx-item:hover {
  background: color-mix(in srgb, var(--panel-text, #e8eef7) 10%, transparent);
}

.msg__ctx-item--danger {
  color: color-mix(in oklab, #fb7185 var(--ck), #ab2443);
}

.msg__ctx-item--danger:hover {
  background: rgb(251 113 133 / 0.14);
}

.msg__composer {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
  padding: 0.65rem 0.85rem 0.25rem;
  border-top: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
}

.msg__emoji {
  position: relative;
  flex: 0 0 auto;
}

.msg__emoji-btn {
  display: inline-flex;
  width: 2.6rem;
  height: 2.6rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.14));
  border-radius: 0.9rem;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  cursor: pointer;
}

.msg__emoji-btn:hover,
.msg__emoji-btn--on {
  color: var(--panel-accent, #69f0ae);
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 50%, transparent);
}

.msg__emoji-pop {
  position: absolute;
  left: 0;
  bottom: calc(100% + 0.5rem);
  z-index: 20;
  width: min(19rem, calc(100vw - 2rem));
  padding: 0.45rem;
  border-radius: 0.9rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.14));
  background: var(--panel-card, #0c1220);
  box-shadow: 0 14px 40px rgb(0 0 0 / calc(0.45 * var(--sh)));
}

.msg__emoji-tabs {
  display: flex;
  gap: 0.2rem;
  padding-bottom: 0.4rem;
  margin-bottom: 0.35rem;
  border-bottom: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
}

.msg__emoji-tab {
  flex: 1 1 0;
  padding: 0.3rem 0;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  font-size: 1.05rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0.65;
}

.msg__emoji-tab:hover {
  opacity: 1;
}

.msg__emoji-tab--on {
  opacity: 1;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
}

.msg__emoji-grid {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 0.1rem;
  max-height: 11rem;
  overflow-y: auto;
}

.msg__emoji-item {
  padding: 0.28rem 0;
  border: 0;
  border-radius: 0.5rem;
  background: transparent;
  font-size: 1.25rem;
  line-height: 1.2;
  cursor: pointer;
}

.msg__emoji-item:hover {
  background: color-mix(in srgb, var(--panel-text, #e8eef7) 12%, transparent);
}

.msg__input {
  flex: 1 1 auto;
  min-height: 2.6rem;
  max-height: 140px;
  padding: 0.6rem 0.8rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.14));
  border-radius: 0.9rem;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.92rem;
  line-height: 1.35;
  resize: none;
  outline: none;
}

.msg__input:focus {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 55%, transparent);
}

.msg__send {
  display: inline-flex;
  flex: 0 0 auto;
  width: 2.6rem;
  height: 2.6rem;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0.9rem;
  background: var(--panel-accent, #69f0ae);
  color: var(--panel-accent-ink, #07140f);
  cursor: pointer;
}

.msg__send:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.msg__privacy,
.msg__send-err,
.msg__notice {
  margin: 0;
  padding: 0.3rem 0.95rem 0.65rem;
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
}

.msg__send-err {
  color: color-mix(in oklab, #fb7185 var(--ck), #ab2443);
}

.msg__notice {
  padding: 0.8rem 0.95rem;
  text-align: center;
  border-top: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
}

.msg__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.9rem;
  border-radius: 0.7rem;
  font-size: 0.84rem;
  font-weight: 800;
  text-decoration: none;
}

.msg__btn--ok {
  background: var(--panel-accent, #69f0ae);
  color: var(--panel-accent-ink, #07140f);
}

.msg__toast {
  position: fixed;
  left: 50%;
  bottom: 1.25rem;
  transform: translateX(-50%);
  z-index: 60;
  margin: 0;
  padding: 0.6rem 1rem;
  border-radius: 0.75rem;
  background: color-mix(in srgb, #0f1a2e var(--dk), #fff);
  border: 1px solid rgb(var(--ink) / 0.14);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.85rem;
  font-weight: 650;
}

/* ---- mobil: tek ekran ---- */
@media (max-width: 760px) {
  .msg__shell {
    grid-template-columns: minmax(0, 1fr);
    height: calc(100dvh - 9.5rem);
    min-height: 26rem;
  }

  .msg__list {
    border-right: 0;
  }

  .msg--thread .msg__list {
    display: none;
  }

  .msg:not(.msg--thread) .msg__thread {
    display: none;
  }

  .msg__back {
    display: inline-flex;
  }

  .msg__bubble {
    max-width: 88%;
  }
}
</style>
