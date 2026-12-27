<script setup lang="ts">
/**
 * Sağ altta duran arkadaş listesi: oyunda olanlar (kaç dakikadır), çevrimiçiler, en son görülenler.
 * Durum /api/friends/status'tan dakikada bir gelir (useFriendStatus). Mesajlar ve Arkadaşlarım sayfasında gizlenir.
 */
import DiscoverAvatar from "~/components/discover/DiscoverAvatar.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { refreshChatConversations, setChatConversationRead } from "~/composables/social/useChatInbox";
import { openThread, setChatState, type ChatThread } from "~/utils/social/chatStore";
import {
  CHAT_MAX_LEN,
  CHAT_SEND_COOLDOWN_MS,
  normalizeChatText,
  type ChatMessage,
} from "~/utils/social/chat";
import { FRIEND_PLATFORMS, type FriendStatus } from "~/utils/social/friendStatus";
import { FRIEND_STATE_RANK, friendStatusText } from "~/utils/social/friendStatusText";

const { tx, locale } = useAppLocale();
const route = useRoute();
const _store = store();
const { friends } = useFriendInbox();
const { status, nowMs, loadStatus } = useFriendStatus();
const en = computed(() => locale.value === "en");
const meUid = computed(() => String(_store.user?.uid || ""));

const hidden = computed(() => /^\/dashboard\/(messages|friends)(\/|$)/.test(route.path));
const open = ref(false);
/** Çevrimdışılar kapalı gelir */
const showAway = ref(false);
const root = ref<HTMLElement | null>(null);
const toggle = ref<HTMLButtonElement | null>(null);

type Row = { uid: string; name: string; photo: string | null; s: FriendStatus | null };
const rows = computed<Row[]>(() =>
  friends.value
    .map((f) => ({ uid: f.otherUid, name: f.otherName, photo: f.otherPhoto, s: status.value[f.otherUid] || null }))
    .sort(
      (a, b) =>
        (a.s ? FRIEND_STATE_RANK[a.s.state] : 3) - (b.s ? FRIEND_STATE_RANK[b.s.state] : 3) ||
        (a.s?.state === "playing" ? (a.s.sinceMs || 0) - (b.s?.sinceMs || 0) : 0) ||
        (b.s?.seenMs || 0) - (a.s?.seenMs || 0),
    ),
);
const playing = computed(() => rows.value.filter((r) => r.s?.state === "playing"));
const online = computed(() => rows.value.filter((r) => r.s?.state === "online"));
const away = computed(() => rows.value.filter((r) => !r.s || r.s.state === "away"));
const activeCount = computed(() => playing.value.length + online.value.length);
const faces = computed(() => [...playing.value, ...online.value].slice(0, 3));
const groups = computed(() =>
  [
    { key: "playing", title: tx("panel.dock.playing"), list: playing.value },
    { key: "online", title: tx("panel.dock.online"), list: online.value },
    { key: "away", title: tx("panel.dock.offline"), list: away.value },
  ].filter((g) => g.list.length),
);
const line = (r: Row) => (r.s ? friendStatusText(r.s, en.value, nowMs.value) : tx("panel.dock.unknown"));
const label = computed(() =>
  playing.value.length
    ? tx("panel.dock.btnPlaying").replace("{n}", String(playing.value.length))
    : activeCount.value
      ? tx("panel.dock.btnOnline").replace("{n}", String(activeCount.value))
      : tx("panel.dock.title"),
);

/** Satıra tıklayınca açılan küçük menü (mesaj / profil) */
const menuFor = ref<string | null>(null);
const toggleMenu = (uid: string) => (menuFor.value = menuFor.value === uid ? null : uid);

/* ── Kutu içi mini sohbet ── */
const chatWith = ref<Row | null>(null);
const msgs = ref<ChatMessage[]>([]);
const chatLoading = ref(false);
const chatError = ref("");
const draft = ref("");
const sending = ref(false);
const sendError = ref("");
const peerReadAt = ref(0);
let thread: ChatThread | null = null;
let lastSendAt = 0;
const scroller = ref<HTMLElement | null>(null);
const inputEl = ref<HTMLTextAreaElement | null>(null);

const isFriend = (uid: string) => friends.value.some((f) => f.otherUid === uid);
const isSeen = (m: ChatMessage) =>
  m.from === meUid.value && !m.pending && m.createdAtMs <= peerReadAt.value;

function fmtChatTime(ms: number) {
  try {
    return new Date(ms).toLocaleTimeString(en.value ? "en-US" : "tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function scrollChatBottom(smooth = true) {
  nextTick(() => {
    const el = scroller.value;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  });
}

async function markChatRead() {
  const o = chatWith.value?.uid;
  if (!o) return;
  try {
    await setChatState(o, "read");
    setChatConversationRead(o);
  } catch {
    /* sıradaki yoklamada */
  }
}

function stopChat() {
  thread?.stop();
  thread = null;
  peerReadAt.value = 0;
}

function openChat(r: Row) {
  menuFor.value = null;
  if (chatWith.value?.uid === r.uid) return;
  stopChat();
  chatWith.value = r;
  msgs.value = [];
  draft.value = "";
  sendError.value = "";
  chatError.value = "";
  const me = meUid.value;
  if (!me) return;
  chatLoading.value = true;
  thread = openThread(me, r.uid, {
    onMessages(list) {
      const grew = list.length > msgs.value.length;
      const last = list[list.length - 1];
      msgs.value = list;
      chatLoading.value = false;
      chatError.value = "";
      if (last && grew) scrollChatBottom();
      if (last && last.from !== me) void markChatRead();
    },
    onPeerRead: (ms) => (peerReadAt.value = Math.max(peerReadAt.value, ms)),
    onTyping: () => {},
    onError() {
      chatLoading.value = false;
      chatError.value = tx("panel.dock.chatFail");
    },
  });
  void markChatRead();
  nextTick(() => inputEl.value?.focus());
}

function backToList() {
  stopChat();
  chatWith.value = null;
  msgs.value = [];
  draft.value = "";
  sendError.value = "";
}

async function sendMsg() {
  const me = meUid.value;
  const current = thread;
  const other = chatWith.value?.uid;
  if (!me || !current || !other || sending.value) return;
  const text = normalizeChatText(draft.value);
  if (!text) return;
  if (text.length > CHAT_MAX_LEN) {
    sendError.value = tx("panel.dock.tooLong");
    return;
  }
  if (!isFriend(other)) {
    sendError.value = tx("panel.dock.onlyFriends");
    return;
  }
  const now = Date.now();
  if (now - lastSendAt < CHAT_SEND_COOLDOWN_MS) return;
  lastSendAt = now;
  sending.value = true;
  sendError.value = "";
  draft.value = "";
  try {
    await current.send(text);
    void refreshChatConversations(me);
    scrollChatBottom();
  } catch {
    if (thread === current && !draft.value) draft.value = text;
    sendError.value = tx("panel.dock.sendFail");
  } finally {
    sending.value = false;
    nextTick(() => inputEl.value?.focus());
  }
}

function onComposeKey(e: KeyboardEvent) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    void sendMsg();
  }
}

function close(focusBack = false) {
  open.value = false;
  menuFor.value = null;
  backToList();
  if (focusBack) toggle.value?.focus();
}
function flip() {
  open.value = !open.value;
  if (open.value) void loadStatus();
}
function onKey(e: KeyboardEvent) {
  if (e.key !== "Escape") return;
  if (menuFor.value) menuFor.value = null;
  else if (chatWith.value) backToList();
  else if (open.value) close(true);
}
function onDown(e: PointerEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) close();
}
watch(() => route.fullPath, () => close());
/** Telefonda liste alttan açılınca arkadaki sayfa kaymasın */
const sheet = import.meta.client ? window.matchMedia("(max-width: 640px)") : null;
watch(open, (v) => {
  if (sheet?.matches) document.documentElement.style.overflow = v ? "hidden" : "";
});
onMounted(() => {
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onDown);
});
onBeforeUnmount(() => {
  document.removeEventListener("keydown", onKey);
  document.removeEventListener("pointerdown", onDown);
  document.documentElement.style.overflow = "";
  stopChat();
});
</script>

<template>
  <div v-if="!hidden" ref="root" class="fdock" :class="{ 'fdock--open': open }">
    <Transition name="fdock-fade">
      <div v-if="open" class="fdock__back" aria-hidden="true" @click="close()" />
    </Transition>
    <Transition name="fdock-pop">
      <section v-if="open" id="fdock-panel" class="fdock__panel" :class="{ 'fdock__panel--chat': chatWith }" role="dialog" :aria-label="tx('panel.dock.title')">
        <!-- ── Kutu içi mini sohbet ── -->
        <template v-if="chatWith">
          <header class="fdock__head fdock__head--chat">
            <button type="button" class="fdock__cback" :aria-label="tx('panel.dock.back')" @click="backToList">
              <v-icon icon="mdi-arrow-left" size="20" />
            </button>
            <span class="fdock__av fdock__av--sm" :data-state="chatWith.s?.state || 'away'">
              <DiscoverAvatar :src="chatWith.photo" :name="chatWith.name" />
              <i class="fdock__dot" aria-hidden="true" />
            </span>
            <strong class="fdock__cname">{{ chatWith.name }}</strong>
            <NuxtLink :to="`/dashboard/messages?with=${chatWith.uid}`" class="fdock__full" :aria-label="tx('panel.dock.openFull')">
              <v-icon icon="mdi-open-in-new" size="16" />
            </NuxtLink>
            <button type="button" class="fdock__x" :aria-label="tx('panel.dock.close')" @click="close(true)">
              <v-icon icon="mdi-close" size="18" />
            </button>
          </header>

          <div ref="scroller" class="fdock__chat">
            <p v-if="chatLoading" class="fdock__chat-note">{{ tx("panel.dock.chatLoading") }}</p>
            <p v-else-if="chatError" class="fdock__chat-note fdock__chat-note--err">{{ chatError }}</p>
            <p v-else-if="!msgs.length" class="fdock__chat-note">{{ tx("panel.dock.chatEmpty") }}</p>
            <template v-else>
              <div
                v-for="m in msgs"
                :key="m.id"
                class="fdock__msg"
                :class="{ 'fdock__msg--me': m.from === meUid, 'fdock__msg--pending': m.pending }"
              >
                <span class="fdock__bubble">{{ m.text }}</span>
                <time class="fdock__mt">
                  {{ fmtChatTime(m.createdAtMs) }}
                  <span v-if="isSeen(m)"> · {{ tx("panel.dock.seen") }}</span>
                </time>
              </div>
            </template>
          </div>

          <form class="fdock__compose" @submit.prevent="sendMsg">
            <textarea
              ref="inputEl"
              v-model="draft"
              rows="1"
              :maxlength="CHAT_MAX_LEN"
              :placeholder="tx('panel.dock.composePh')"
              class="fdock__input"
              @keydown="onComposeKey"
            />
            <button type="submit" class="fdock__send" :disabled="sending || !draft.trim()" :aria-label="tx('panel.dock.sendMsg')">
              <v-icon icon="mdi-send" size="18" />
            </button>
          </form>
          <p v-if="sendError" class="fdock__cerr" role="alert">{{ sendError }}</p>
        </template>

        <!-- ── Arkadaş listesi ── -->
        <template v-else>
        <header class="fdock__head">
          <strong>{{ tx("panel.dock.title") }}</strong>
          <span v-if="activeCount" class="fdock__sum">{{ tx("panel.dock.btnOnline").replace("{n}", String(activeCount)) }}</span>
          <button type="button" class="fdock__x" :aria-label="tx('panel.dock.close')" @click="close(true)">
            <v-icon icon="mdi-close" size="18" />
          </button>
        </header>

        <div class="fdock__body">
          <div v-if="!rows.length" class="fdock__empty">
            <v-icon icon="mdi-account-multiple-plus-outline" size="30" />
            <p>{{ tx("panel.dock.empty") }}</p>
            <NuxtLink to="/dashboard/friends" class="fdock__cta">{{ tx("panel.dock.find") }}</NuxtLink>
          </div>
          <section v-for="g in groups" :key="g.key" class="fdock__group" :class="`fdock__group--${g.key}`">
            <h3 v-if="g.key !== 'away'">
              <i v-if="g.key === 'playing'" class="fdock__live-dot" aria-hidden="true" />{{ g.title }} <span>{{ g.list.length }}</span>
            </h3>
            <h3 v-else>
              <button type="button" class="fdock__fold" :aria-expanded="showAway" @click="showAway = !showAway">
                {{ g.title }} <span>{{ g.list.length }}</span>
                <v-icon :icon="showAway ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" aria-hidden="true" />
              </button>
            </h3>
            <ul v-show="g.key !== 'away' || showAway">
              <li v-for="r in g.list" :key="r.uid" class="fdock__row" :data-state="r.s?.state || 'away'">
                <button
                  type="button"
                  class="fdock__who"
                  :aria-expanded="menuFor === r.uid"
                  :aria-controls="`fdock-menu-${r.uid}`"
                  @click="toggleMenu(r.uid)"
                >
                  <span class="fdock__av">
                    <DiscoverAvatar :src="r.photo" :name="r.name" />
                    <i class="fdock__dot" aria-hidden="true" />
                  </span>
                  <span class="fdock__txt">
                    <strong>{{ r.name }}</strong>
                    <span v-if="r.s?.state === 'playing' && r.s.game" class="fdock__game">
                      <v-icon v-if="r.s.platform" :icon="FRIEND_PLATFORMS[r.s.platform].icon" size="13" aria-hidden="true" />
                      {{ r.s.game }}
                    </span>
                    <small>{{ line(r) }}</small>
                  </span>
                </button>
                <img v-if="r.s?.state === 'playing' && r.s.image" :src="r.s.image" alt="" class="fdock__cover" referrerpolicy="no-referrer" loading="lazy" @error="($event.target as HTMLImageElement).style.display = 'none'" />
                <v-icon
                  icon="mdi-chevron-down"
                  size="18"
                  class="fdock__caret"
                  :class="{ 'fdock__caret--on': menuFor === r.uid }"
                  aria-hidden="true"
                />
                <div v-if="menuFor === r.uid" :id="`fdock-menu-${r.uid}`" class="fdock__menu">
                  <button type="button" class="fdock__act" @click="openChat(r)">
                    <v-icon icon="mdi-message-text-outline" size="17" />
                    {{ tx("panel.dock.sendMsg") }}
                  </button>
                  <NuxtLink :to="`/oyuncu/${r.uid}`" class="fdock__act">
                    <v-icon icon="mdi-account-outline" size="17" />
                    {{ tx("panel.dock.profile") }}
                  </NuxtLink>
                </div>
              </li>
            </ul>
          </section>
        </div>

        <NuxtLink to="/dashboard/friends" class="fdock__all">{{ tx("panel.dock.all") }}</NuxtLink>
        </template>
      </section>
    </Transition>

    <button
      ref="toggle"
      type="button"
      class="fdock__btn"
      :class="{ 'fdock__btn--live': playing.length }"
      :aria-expanded="open"
      aria-controls="fdock-panel"
      @click="flip"
    >
      <span v-if="faces.length" class="fdock__faces" aria-hidden="true">
        <DiscoverAvatar v-for="f in faces" :key="f.uid" :src="f.photo" :name="f.name" class="fdock__face" />
      </span>
      <v-icon v-else icon="mdi-account-group-outline" size="22" aria-hidden="true" />
      <span class="fdock__label">{{ label }}</span>
      <i v-if="activeCount" class="fdock__count" aria-hidden="true">{{ activeCount }}</i>
    </button>
  </div>
</template>

<style scoped>
.fdock {
  --live: #f43f5e;
  --on: #34d399;
  position: fixed;
  right: max(1rem, env(safe-area-inset-right));
  bottom: max(1rem, env(safe-area-inset-bottom));
  z-index: 60;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.6rem;
  pointer-events: none;
}
.fdock > * {
  pointer-events: auto;
}

.fdock__btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 3rem;
  padding: 0.4rem 1rem 0.4rem 0.5rem;
  border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.25));
  border-radius: 99px;
  background: var(--panel-card, #0f1623);
  box-shadow: 0 12px 30px -10px rgb(0 0 0 / 0.55);
  color: var(--panel-text, #e8eef7);
  font-size: 0.88rem;
  font-weight: 700;
  transition: transform 0.18s ease, border-color 0.18s ease;
}
.fdock__btn:hover {
  transform: translateY(-2px);
  border-color: var(--panel-accent, #6ee7b7);
}
.fdock__btn:focus-visible {
  outline: 3px solid var(--panel-accent, #6ee7b7);
  outline-offset: 3px;
}
.fdock__btn > .v-icon {
  margin-left: 0.35rem;
}
.fdock__btn--live {
  border-color: color-mix(in srgb, var(--live) 55%, transparent);
  animation: fdock-ring 2.2s ease-in-out infinite;
}
.fdock__faces {
  display: flex;
}
.fdock__face {
  width: 2rem;
  height: 2rem;
  border: 2px solid var(--panel-card, #0f1623);
  border-radius: 50%;
  font-size: 0.8rem;
}
.fdock__face + .fdock__face {
  margin-left: -0.6rem;
}
.fdock__count {
  display: none;
  position: absolute;
  top: -0.3rem;
  right: -0.3rem;
  min-width: 1.3rem;
  height: 1.3rem;
  padding: 0 0.3rem;
  border-radius: 99px;
  background: var(--on);
  color: #052e1f;
  font-size: 0.72rem;
  font-style: normal;
  font-weight: 800;
  line-height: 1.3rem;
  text-align: center;
}
.fdock__btn--live .fdock__count {
  background: var(--live);
  color: #fff;
}

.fdock__panel {
  display: flex;
  flex-direction: column;
  width: min(22rem, calc(100vw - 2rem));
  max-height: min(34rem, calc(100dvh - 7rem));
  overflow: hidden;
  border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.25));
  border-radius: 1.1rem;
  background: var(--panel-card, #0f1623);
  box-shadow: 0 24px 60px -16px rgb(0 0 0 / 0.65);
  color: var(--panel-text, #e8eef7);
  transform-origin: bottom right;
}
.fdock__head {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.8rem 0.6rem 0.6rem 1rem;
  border-bottom: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2));
}
.fdock__head strong {
  font-size: 1rem;
}
.fdock__sum {
  flex: 1;
  color: var(--panel-muted, #9fb0c4);
  font-size: 0.8rem;
}
.fdock__x {
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  margin-left: auto;
  border-radius: 50%;
  color: var(--panel-muted, #9fb0c4);
}
.fdock__x:hover {
  background: rgb(148 163 184 / 0.14);
  color: var(--panel-text, #e8eef7);
}
.fdock__body {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.3rem 0.4rem 0.5rem;
}
.fdock__group h3 {
  margin: 0.7rem 0.6rem 0.3rem;
  color: var(--panel-muted, #9fb0c4);
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.fdock__group h3 span {
  margin-left: 0.25rem;
  opacity: 0.7;
}
.fdock__group--playing h3 {
  color: color-mix(in oklab, #fb7185 var(--ck, 100%), #be123c);
}
.fdock__group ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.fdock__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  border-radius: 0.75rem;
}
.fdock__who {
  border: 0;
  background: none;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.fdock__caret {
  flex: none;
  margin-right: 0.45rem;
  opacity: 0.55;
  transition: transform 0.2s ease;
}
.fdock__caret--on {
  transform: rotate(180deg);
}
/* Satır altında açılan iki düğme */
.fdock__menu {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.4rem;
  flex-basis: 100%;
  padding: 0 0.6rem 0.6rem;
  animation: fdock-menu 0.16s ease-out;
}
.fdock__act {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.45rem 0.6rem;
  border-radius: 0.6rem;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.05);
  color: inherit;
  font-size: 0.8rem;
  font-weight: 700;
  text-decoration: none;
}
.fdock__act:hover,
.fdock__act:focus-visible {
  background: color-mix(in srgb, var(--panel-accent, #34d399) 16%, transparent);
  border-color: color-mix(in srgb, var(--panel-accent, #34d399) 40%, transparent);
}
@keyframes fdock-menu {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
.fdock__row:hover {
  background: rgb(148 163 184 / 0.1);
}
/* Oyundakiler: kırmızı, nabız gibi atan çerçeve */
.fdock__row[data-state="playing"] {
  margin: 0.2rem 0.1rem 0.35rem;
  border: 1px solid color-mix(in srgb, var(--live) 60%, transparent);
  background: linear-gradient(90deg, rgb(244 63 94 / 0.14), rgb(244 63 94 / 0.03) 70%);
  animation: fdock-ring 2.2s ease-in-out infinite;
}
@keyframes fdock-ring {
  0%, 100% { box-shadow: 0 0 0 0 rgb(244 63 94 / 0.0), inset 0 0 0 0 rgb(244 63 94 / 0); border-color: color-mix(in srgb, var(--live) 45%, transparent); }
  50% { box-shadow: 0 0 14px 1px rgb(244 63 94 / 0.35), inset 0 0 10px rgb(244 63 94 / 0.12); border-color: var(--live); }
}
.fdock__cover {
  flex: none;
  width: 3.6rem;
  height: 1.9rem;
  border-radius: 0.4rem;
  object-fit: cover;
}
.fdock__badge {
  flex: none;
  padding: 0.1rem 0.45rem;
  border-radius: 99px;
  background: var(--live);
  color: #fff;
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.fdock__live-dot {
  display: inline-block;
  width: 0.5rem;
  height: 0.5rem;
  margin-right: 0.4rem;
  border-radius: 50%;
  background: var(--live);
  vertical-align: 0.05rem;
  animation: fdock-pulse 1.8s ease-out infinite;
}
.fdock__fold {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  min-height: 1.75rem;
  color: inherit;
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
}
.fdock__fold:hover {
  color: var(--panel-text, #e8eef7);
}
.fdock__fold:focus-visible {
  outline: 2px solid var(--panel-accent, #6ee7b7);
  outline-offset: 2px;
  border-radius: 0.3rem;
}
.fdock__who {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 0.7rem;
  min-width: 0;
  padding: 0.5rem 0.6rem;
  border-radius: inherit;
  color: inherit;
  text-decoration: none;
}
.fdock__av {
  position: relative;
  flex: none;
  width: 2.4rem;
  height: 2.4rem;
}
.fdock__av > :first-child {
  width: 100%;
  height: 100%;
  border-radius: 50%;
}
.fdock__row[data-state="away"] .fdock__av > :first-child {
  filter: grayscale(0.85);
  opacity: 0.7;
}
.fdock__dot {
  position: absolute;
  right: -1px;
  bottom: -1px;
  width: 0.8rem;
  height: 0.8rem;
  border: 2px solid var(--panel-card, #0f1623);
  border-radius: 50%;
  background: #64748b;
}
.fdock__row[data-state="online"] .fdock__dot {
  background: var(--on);
}
.fdock__row[data-state="playing"] .fdock__dot {
  background: var(--live);
  animation: fdock-pulse 1.8s ease-out infinite;
}
@keyframes fdock-pulse {
  0% { box-shadow: 0 0 0 0 rgb(244 63 94 / 0.55); }
  100% { box-shadow: 0 0 0 7px rgb(244 63 94 / 0); }
}
.fdock__txt {
  display: grid;
  min-width: 0;
  line-height: 1.3;
}
.fdock__txt strong,
.fdock__game,
.fdock__txt small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fdock__txt strong {
  font-size: 0.9rem;
}
.fdock__game {
  color: var(--panel-text, #e8eef7);
  font-size: 0.8rem;
  font-weight: 600;
}
.fdock__txt small {
  color: var(--panel-muted, #9fb0c4);
  font-size: 0.75rem;
}
.fdock__row[data-state="playing"] small {
  color: color-mix(in oklab, #fb7185 var(--ck, 100%), #be123c);
}
.fdock__who:focus-visible,
.fdock__act:focus-visible,
.fdock__x:focus-visible,
.fdock__all:focus-visible,
.fdock__cta:focus-visible {
  outline: 2px solid var(--panel-accent, #6ee7b7);
  outline-offset: 1px;
}
.fdock__empty {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 1.6rem 1rem;
  color: var(--panel-muted, #9fb0c4);
  text-align: center;
}
.fdock__empty p {
  margin: 0;
  font-size: 0.88rem;
}
.fdock__cta,
.fdock__all {
  color: var(--panel-accent, #6ee7b7);
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}
.fdock__all {
  display: block;
  padding: 0.75rem;
  border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2));
  text-align: center;
}
.fdock__all:hover {
  background: rgb(148 163 184 / 0.08);
}

/* ── Kutu içi mini sohbet ── */
/* Sohbet açıkken kutu rahat/uzun olsun */
.fdock__panel--chat {
  height: min(33rem, calc(100dvh - 6rem));
}
.fdock__head--chat {
  gap: 0.5rem;
  padding: 0.6rem 0.5rem 0.6rem 0.4rem;
}
.fdock__cback {
  display: grid;
  place-items: center;
  flex: none;
  width: 2.1rem;
  height: 2.1rem;
  border-radius: 50%;
  color: var(--panel-muted, #9fb0c4);
}
.fdock__cback:hover {
  background: rgb(148 163 184 / 0.14);
  color: var(--panel-text, #e8eef7);
}
.fdock__av--sm {
  width: 2rem;
  height: 2rem;
}
.fdock__av--sm[data-state="online"] .fdock__dot {
  background: var(--on);
}
.fdock__av--sm[data-state="playing"] .fdock__dot {
  background: var(--live);
}
.fdock__cname {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 0.95rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fdock__full {
  display: grid;
  place-items: center;
  flex: none;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  color: var(--panel-muted, #9fb0c4);
}
.fdock__full:hover {
  background: rgb(148 163 184 / 0.14);
  color: var(--panel-text, #e8eef7);
}
.fdock__cback:focus-visible,
.fdock__full:focus-visible,
.fdock__send:focus-visible {
  outline: 2px solid var(--panel-accent, #6ee7b7);
  outline-offset: 1px;
}
.fdock__chat {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.35rem;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0.7rem 0.75rem;
  min-height: 9rem;
}
.fdock__chat-note {
  margin: auto;
  color: var(--panel-muted, #9fb0c4);
  font-size: 0.85rem;
  text-align: center;
}
.fdock__chat-note--err {
  color: #fb7185;
}
.fdock__msg {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  max-width: 82%;
}
.fdock__msg--me {
  align-self: flex-end;
  align-items: flex-end;
}
.fdock__bubble {
  padding: 0.45rem 0.7rem;
  border-radius: 1rem 1rem 1rem 0.3rem;
  background: rgb(148 163 184 / 0.16);
  color: var(--panel-text, #e8eef7);
  font-size: 0.86rem;
  line-height: 1.35;
  white-space: pre-wrap;
  word-break: break-word;
}
.fdock__msg--me .fdock__bubble {
  border-radius: 1rem 1rem 0.3rem 1rem;
  background: linear-gradient(135deg, #0f9d7a 0%, #0b7a8f 100%);
  color: #fff;
}
.fdock__msg--pending .fdock__bubble {
  opacity: 0.6;
}
.fdock__mt {
  margin-top: 0.12rem;
  padding: 0 0.3rem;
  color: var(--panel-muted, #9fb0c4);
  font-size: 0.66rem;
}
.fdock__compose {
  display: flex;
  align-items: flex-end;
  gap: 0.4rem;
  padding: 0.5rem;
  border-top: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.2));
}
.fdock__input {
  flex: 1;
  max-height: 6rem;
  padding: 0.5rem 0.65rem;
  border: 1px solid var(--panel-card-border, rgb(148 163 184 / 0.25));
  border-radius: 0.8rem;
  background: rgb(var(--ink) / 0.05);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.86rem;
  line-height: 1.35;
  resize: none;
}
.fdock__input:focus-visible {
  outline: none;
  border-color: var(--panel-accent, #6ee7b7);
}
.fdock__send {
  display: grid;
  place-items: center;
  flex: none;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 50%;
  background: var(--panel-accent, #34d399);
  color: #05140e;
  transition: opacity 0.15s ease;
}
.fdock__send:disabled {
  opacity: 0.45;
  cursor: default;
}
.fdock__cerr {
  margin: 0;
  padding: 0 0.75rem 0.5rem;
  color: #fb7185;
  font-size: 0.75rem;
}

.fdock-pop-enter-active,
.fdock-pop-leave-active {
  transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.fdock-pop-enter-from,
.fdock-pop-leave-to {
  opacity: 0;
  transform: translateY(10px) scale(0.96);
}

.fdock__back {
  display: none;
}
.fdock-fade-enter-active,
.fdock-fade-leave-active {
  transition: opacity 0.2s ease;
}
.fdock-fade-enter-from,
.fdock-fade-leave-to {
  opacity: 0;
}

/* Telefon: yalnız yuvarlak düğme + sayaç; liste alttan açılır, arkası kararır */
@media (max-width: 640px) {
  .fdock__back {
    display: block;
    position: fixed;
    inset: 0;
    background: rgb(2 6 15 / 0.62);
    backdrop-filter: blur(3px);
  }
  .fdock__label {
    display: none;
  }
  .fdock__btn {
    width: 3.25rem;
    height: 3.25rem;
    justify-content: center;
    padding: 0;
  }
  .fdock__btn > .v-icon {
    margin: 0;
  }
  .fdock__faces .fdock__face:not(:first-child) {
    display: none;
  }
  .fdock__face {
    width: 2.6rem;
    height: 2.6rem;
  }
  .fdock__count {
    display: block;
  }
  .fdock--open .fdock__btn {
    display: none;
  }
  .fdock__panel {
    position: fixed;
    inset: auto 0 0;
    width: 100%;
    max-height: 75dvh;
    border-radius: 1.1rem 1.1rem 0 0;
    border-bottom: 0;
    padding-bottom: env(safe-area-inset-bottom);
    box-shadow: 0 -18px 50px -12px rgb(0 0 0 / 0.7);
  }
}
@media (prefers-reduced-motion: reduce) {
  .fdock__btn,
  .fdock-pop-enter-active,
  .fdock-pop-leave-active,
  .fdock-fade-enter-active,
  .fdock-fade-leave-active {
    transition: none;
  }
  .fdock__row[data-state="playing"] .fdock__dot,
  .fdock__row[data-state="playing"],
  .fdock__btn--live,
  .fdock__live-dot {
    animation: none;
  }
}
</style>
