<script setup lang="ts">
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { useFeatureAnnouncements } from "~/composables/site/useFeatureAnnouncements";
import { formatNotifFull, formatNotifTime } from "~/utils/social/notifTime";
import { formatReleaseDate } from "~/utils/games/upcomingGames";
import { priceText } from "~/utils/radar/priceAlert";

withDefaults(
  defineProps<{
    /** compact = sadece ikon (panel appbar); bar = keşfet nav */
    variant?: "compact" | "bar";
  }>(),
  { variant: "compact" }
);

const { tx, locale } = useAppLocale();
const {
  notifications,
  incomingRequests,
  unreadCount,
  loading,
  pollError,
  busyUid,
  open,
  refresh,
  acceptFriend,
  declineFriend,
  markRead,
  markAllRead,
  dismissNotification,
} = useFriendInbox();

const {
  pending: annPending,
  ensureLoaded: loadAnnouncements,
  openAnnouncement,
  markSeen: markAnnSeen,
} = useFeatureAnnouncements();

/** Rozet: arkadaşlık bildirimleri + okunmamış duyurular */
const totalUnread = computed(() => unreadCount.value + annPending.value.length);

function onOpenAnn(id: string) {
  open.value = false;
  openAnnouncement(id);
}

async function onMarkAll() {
  annPending.value.forEach((a) => markAnnSeen(a.id));
  if (unreadCount.value) await markAllRead();
}

const root = ref<HTMLElement | null>(null);

function onDocumentClick(e: MouseEvent) {
  if (!root.value?.contains(e.target as Node)) open.value = false;
}

onMounted(() => {
  document.addEventListener("click", onDocumentClick);
  void loadAnnouncements();
});
onUnmounted(() => document.removeEventListener("click", onDocumentClick));

async function onAccept(fromUid: string, notifId: string) {
  if (fromUid === "test_user") {
    await dismissNotification(notifId);
    return;
  }
  await acceptFriend(fromUid);
  await markRead(notifId);
}

async function onDecline(fromUid: string, notifId: string) {
  if (fromUid === "test_user") {
    await dismissNotification(notifId);
    return;
  }
  await declineFriend(fromUid);
}

/**
 * Zil açılınca görülen bildirimler okundu sayılır (rozet sıfırlanır); listede kalırlar.
 * Yanıt bekleyen arkadaşlık istekleri yanıtlanana kadar okunmamış kalır.
 */
const seenNow = ref(new Set<string>());
function markSeenOnOpen() {
  const fresh = notifications.value.filter((n) => !n.read && !canRespond(n));
  if (!fresh.length) return;
  seenNow.value = new Set([...seenNow.value, ...fresh.map((n) => n.id)]);
  for (const n of fresh) void markRead(n.id);
}
watch(open, (v) => {
  if (!v) seenNow.value = new Set();
});

async function onOpenToggle() {
  open.value = !open.value;
  if (!open.value) return;
  markSeenOnOpen();
  await refresh();
  if (open.value) markSeenOnOpen();
}

/** Okundu işareti; bildirim zilde (son 10) ve Bildirim merkezinde kalır */
async function onMarkRead(id: string) {
  await markRead(id);
}

/** Yanıt gerektirmeyen bildirime tıklayınca okundu say */
function onItemClick(n: (typeof notifications.value)[number]) {
  if (n.type === "quiz_invite") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo("/dashboard/quiz");
    return;
  }
  if (n.type === "finished_sync" || n.type === "year_recap") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(n.type === "year_recap" ? "/dashboard/yil-ozeti" : "/dashboard");
    return;
  }
  if (n.type === "gift_result" || n.type === "gift_invite" || n.type === "gift_approved" || n.type === "gift_rejected" || n.type === "gift_warn" || n.type === "gift_request") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(n.type === "gift_request" ? "/dashboard/kampanya-yonetimi" : "/dashboard/oyun-hediyesi");
    return;
  }
  if (n.type === "guide_review" || n.type === "guide_ready" || n.type === "guide_video") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(n.type !== "guide_ready" ? "/dashboard/oyun-rehberleri" : `/oyun-rehberi/${encodeURIComponent(n.slug || "")}`);
    return;
  }
  if (n.type === "translate_request" || n.type === "translate_ok" || n.type === "translate_no") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(n.type === "translate_request" ? "/dashboard/oyun-cevirisi" : "/turkce-altyazi");
    return;
  }
  if (n.type === "forum_review") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo("/dashboard/forum-yonetimi");
    return;
  }
  if (n.type === "link_claim") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo("/dashboard/jeton-talepleri");
    return;
  }
  if (n.type === "tokens") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(n.games?.length ? "/dashboard/rozetler#jeton" : "/dashboard/ne-oynasam");
    return;
  }
  if (n.type === "price_drop" || n.type === "release_date") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo("/dashboard/radar");
    return;
  }
  if (n.type === "pixel_duel" || n.type === "pixel_result") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(`/dashboard/piksel-avi?duel=${encodeURIComponent(n.duelId || "")}`);
    return;
  }
  if (n.type === "badge" || n.type === "profile_view") {
    open.value = false;
    if (!n.read) void markRead(n.id);
    void navigateTo(n.type === "badge" ? "/dashboard/rozetler" : `/oyuncu/${n.fromUid}`);
    return;
  }
  if (canRespond(n) || n.read) return;
  void markRead(n.id);
}

const tokensLine = (n: { count?: number; games?: string[] }) =>
  tx(n.games?.length ? "panel.notify.linkTokens" : "panel.notify.tokens").replace("{n}", String(n.count || 1)).replace("{p}", (n.games || []).join(", "));

const PLATFORM_ICON: Record<string, string> = {
  steam: "mdi-steam",
  psn: "mdi-sony-playstation",
  xbox: "mdi-microsoft-xbox",
};

function onLiveOpen(n: (typeof notifications.value)[number]) {
  open.value = false;
  if (!n.read) void markRead(n.id);
}

/** Zil listesi: son BELL_MAX bildirim, okunmuşlar da (soluk görünür). Yenisi geldikçe en eskisi düşer */
const BELL_MAX = 10;
const bellItems = computed(() => [...notifications.value].sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0)).slice(0, BELL_MAX));

const isGuide = (n: (typeof notifications.value)[number]) => n.type === "guide_review" || n.type === "guide_ready" || n.type === "guide_video" || n.type === "price_drop" || n.type === "release_date";
const releaseLine = (n: (typeof notifications.value)[number]) =>
  tx(n.moved ? "panel.notify.releaseMoved" : "panel.notify.releaseSet")
    .replace("{game}", n.game || "")
    .replace("{date}", n.date ? formatReleaseDate(n.date) : "");
const priceLine = (n: (typeof notifications.value)[number]) =>
  tx(n.low ? "panel.notify.priceLow" : "panel.notify.priceCut")
    .replace("{game}", n.game || "")
    .replace("{shop}", n.shop || "Steam")
    .replace("{price}", n.price ? priceText(n.price, n.currency ?? null, locale.value === "en") : "")
    .replace("{cut}", String(n.cut || ""));

function canRespond(n: (typeof notifications.value)[number]) {
  if (n.type !== "friend_request" || n.resolved) return false;
  if (n.isTest) return true;
  return incomingRequests.value.some((r) => r.otherUid === n.fromUid);
}

const when = (ms: number) => formatNotifTime(ms, locale.value as "tr" | "en");
const whenFull = (ms: number) =>
  formatNotifFull(ms, locale.value as "tr" | "en");
</script>

<template>
  <div
    ref="root"
    class="pnb"
    :class="{ 'pnb--bar': variant === 'bar' }"
  >
    <button
      type="button"
      class="pnb__trigger"
      :class="{ 'pnb__trigger--open': open }"
      :aria-expanded="open"
      :aria-label="tx('panel.notify.title')"
      :title="tx('panel.notify.title')"
      @click="onOpenToggle"
    >
      <v-icon icon="mdi-bell-outline" size="20" />
      <span v-if="totalUnread > 0" class="pnb__badge">{{
        totalUnread > 9 ? "9+" : totalUnread
      }}</span>
    </button>

    <Transition name="pnb-pop">
      <div v-if="open" class="pnb__menu" role="dialog" :aria-label="tx('panel.notify.title')">
        <div class="pnb__head">
          <div>
            <strong>{{ tx("panel.notify.title") }}</strong>
          </div>
          <div class="pnb__head-actions">
            <NuxtLink
              class="pnb__center-link"
              to="/dashboard/notifications"
              :title="tx('panel.notify.openCenter')"
              @click="open = false"
            >
              <v-icon icon="mdi-bell-ring-outline" size="15" />
              {{ tx("panel.notify.allLink") }}
            </NuxtLink>
            <button
              type="button"
              class="pnb__ghost pnb__ghost--icon"
              :disabled="loading"
              :title="tx('panel.notify.refresh')"
              :aria-label="tx('panel.notify.refresh')"
              @click="refresh"
            >
              <v-icon
                icon="mdi-refresh"
                size="18"
                :class="{ 'pnb__spin': loading }"
              />
            </button>
            <button
              v-if="totalUnread"
              type="button"
              class="pnb__ghost pnb__ghost--icon"
              :title="tx('panel.notify.markAll')"
              :aria-label="tx('panel.notify.markAll')"
              @click="onMarkAll"
            >
              <v-icon icon="mdi-check-all" size="18" />
            </button>
          </div>
        </div>

        <p v-if="pollError" class="pnb__err">{{ pollError }}</p>

        <ul v-if="annPending.length" class="pnb__list">
          <li
            v-for="a in annPending"
            :key="a.id"
            class="pnb__item pnb__item--unread pnb__item--ann"
            :style="{ '--ann-accent': a.accent }"
            @click="onOpenAnn(a.id)"
          >
            <span class="pnb__unread" aria-hidden="true" />
            <span class="pnb__ann-ico" aria-hidden="true">
              <v-icon :icon="a.icon" size="18" />
            </span>
            <button type="button" class="pnb__ann-btn">
              <small>{{ tx("panel.announce.badge") }}</small>
              <strong>{{ a.title }}</strong>
            </button>
          </li>
        </ul>

        <ul v-if="bellItems.length" class="pnb__list">
          <li v-for="n in bellItems" :key="n.id" class="pnb__li">
          <NuxtLink
            v-if="n.type === 'friend_live'"
            :to="`/oyuncu/${n.fromUid}`"
            class="pnb__lcard"
            @click="onLiveOpen(n)"
          >
            <div class="pnb__lcard-media">
              <img v-if="n.gameImage" :src="n.gameImage" alt="" loading="lazy" />
              <span v-else class="pnb__lcard-ph">
                <v-icon :icon="PLATFORM_ICON[n.platform || 'steam']" size="34" />
              </span>
              <span class="pnb__lcard-live">
                <span class="pnb__live-dot" aria-hidden="true" />
                {{ tx("panel.notify.liveBadge") }}
              </span>
              <v-icon
                v-if="n.platform"
                :icon="PLATFORM_ICON[n.platform]"
                size="16"
                class="pnb__lcard-plat"
              />
            </div>
            <div class="pnb__lcard-body">
              <img v-if="n.fromPhoto" :src="n.fromPhoto" alt="" class="pnb__lcard-av" />
              <span v-else class="pnb__lcard-av pnb__av--fb">{{ n.fromName.slice(0, 1) }}</span>
              <div class="pnb__lcard-copy">
                <p>
                  <strong>{{ n.fromName }}</strong>
                  {{ tx("panel.notify.friendLiveShort") }}
                </p>
                <strong class="pnb__lcard-game">{{ n.game }}</strong>
                <small :title="whenFull(n.createdAtMs)">{{ when(n.createdAtMs) }}</small>
              </div>
            </div>
          </NuxtLink>
          <div
            v-else
            class="pnb__item"
            :class="{ 'pnb__item--unread': !n.read, 'pnb__item--click': !canRespond(n), 'pnb__item--bg': isGuide(n) && n.gameImage }"
            :style="isGuide(n) && n.gameImage ? { '--nbg': `url(${n.gameImage})` } : undefined"
            @click="onItemClick(n)"
          >
            <span
              v-if="!n.read"
              class="pnb__unread"
              :title="tx('panel.notify.unread')"
              :aria-label="tt('Okunmadı')"
            />
            <div class="pnb__av-wrap">
              <BadgeMedal
                v-if="n.type === 'badge' && n.badgeId"
                :id="n.badgeId"
                :t="n.tier || 1"
                :size="36"
              />
              <span v-else-if="n.type === 'quiz_invite'" class="pnb__av pnb__av--quiz">
                <v-icon icon="mdi-head-question-outline" size="20" />
              </span>
              <span v-else-if="n.type === 'tokens'" class="pnb__av pnb__av--tok">
                <v-icon icon="mdi-gift-outline" size="20" />
              </span>
              <span v-else-if="n.type === 'finished_sync'" class="pnb__av pnb__av--fin">
                <v-icon icon="mdi-flag-checkered" size="20" />
              </span>
              <span v-else-if="n.type === 'price_drop'" class="pnb__av pnb__av--price">
                <v-icon icon="mdi-tag-heart-outline" size="19" />
              </span>
              <span v-else-if="n.type === 'release_date'" class="pnb__av pnb__av--price">
                <v-icon icon="mdi-calendar-star" size="19" />
              </span>
              <span v-else-if="isGuide(n)" class="pnb__av pnb__av--guide">
                <v-icon icon="mdi-book-open-variant" size="19" />
              </span>
              <span v-else-if="n.type === 'year_recap'" class="pnb__av pnb__av--recap">
                <v-icon icon="mdi-movie-open-star-outline" size="20" />
              </span>
              <img
                v-else-if="n.fromPhoto"
                :src="n.fromPhoto"
                alt=""
                class="pnb__av"
              />
              <span v-else class="pnb__av pnb__av--fb">{{
                n.fromName.slice(0, 1)
              }}</span>
            </div>
            <div class="pnb__body">
              <p v-if="n.type === 'friend_request'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.friendRequest") }}
                <em v-if="n.isTest"> (test)</em>
              </p>
              <template v-else-if="n.type === 'suggestion_reply'">
                <p>
                  <strong>{{ n.fromName }}</strong>
                  {{ tx("panel.notify.suggestionReply") }}
                </p>
                <p class="pnb__sug-msg">{{ n.message }}</p>
                <small v-if="n.snippet" class="pnb__sug-snip">“{{ n.snippet }}”</small>
              </template>
              <template v-else-if="n.type === 'quiz_invite'">
                <p><strong>{{ tx("panel.notify.quizInviteTitle") }}</strong></p>
                <p>{{ tx("panel.notify.quizInviteText") }}</p>
                <span class="pnb__quiz-cta">
                  {{ tx("panel.notify.quizInviteCta") }}
                  <v-icon icon="mdi-arrow-right" size="15" />
                </span>
              </template>
              <template v-else-if="n.type === 'finished_sync'">
                <p><strong>{{ tx("panel.notify.finishedSyncTitle") }}</strong></p>
                <p>{{ tx("panel.notify.finishedSyncText").replace("{n}", String(n.count || "")) }}</p>
                <small v-if="n.games?.length" class="pnb__sug-snip">{{ n.games.join(" · ") }}</small>
                <span class="pnb__quiz-cta pnb__fin-cta">
                  {{ tx("panel.notify.finishedSyncCta") }}
                  <v-icon icon="mdi-arrow-right" size="15" />
                </span>
              </template>
              <template v-else-if="n.type === 'year_recap'">
                <p><strong>{{ tx("panel.notify.recapTitle") }}</strong></p>
                <p>{{ tx("panel.notify.recapText").replace("{n}", String(n.count || "")) }}</p>
                <span class="pnb__quiz-cta pnb__recap-cta">
                  {{ tx("panel.notify.recapCta") }}
                  <v-icon icon="mdi-play" size="15" />
                </span>
              </template>
              <p v-else-if="n.type === 'guide_review'">{{ tx("panel.notify.guideReview").replace("{game}", n.game || "") }}</p>
              <p v-else-if="n.type === 'guide_ready'">{{ tx("panel.notify.guideReady").replace("{game}", n.game || "") }}</p>
              <p v-else-if="n.type === 'price_drop'">{{ priceLine(n) }}</p>
              <p v-else-if="n.type === 'release_date'">{{ releaseLine(n) }}</p>
              <p v-else-if="n.type === 'guide_video'">{{ tx("panel.notify.guideVideo").replace("{game}", n.game || "") }}</p>
              <p v-else-if="n.type === 'forum_review'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.forumReview") }}
              </p>
              <p v-else-if="n.type === 'link_claim'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.linkClaim").replace("{game}", n.game || "") }}
              </p>
              <p v-else-if="n.type === 'translate_request'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.translateRequest").replace("{game}", n.game || "") }}
              </p>
              <p v-else-if="n.type === 'translate_ok' || n.type === 'translate_no'">
                {{ tx(n.type === "translate_ok" ? "panel.notify.translateOk" : "panel.notify.translateNo").replace("{game}", n.game || "") }}
              </p>
              <p v-else-if="n.type === 'tokens'">
                <strong>{{ n.fromName }}</strong>
                {{ tokensLine(n) }}
              </p>
              <p v-else-if="n.type === 'pixel_duel'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.pixelDuel") }}
              </p>
              <p v-else-if="n.type === 'pixel_result'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.pixelResult").replace("{n}", String(n.count || 1)) }}
              </p>
              <p v-else-if="n.type === 'gift_result'">
                <template v-if="n.fromUid"><strong>{{ n.fromName }}</strong> {{ tx("panel.notify.giftWinner").replace("{n}", String(n.count || 0)) }}</template>
                <template v-else>{{ tx("panel.notify.giftNoWinner").replace("{n}", String(n.count || 0)) }}</template>
              </p>
              <p v-else-if="n.type === 'gift_invite'">{{ tx("panel.notify.giftInvite") }}</p>
              <p v-else-if="n.type === 'gift_request'">{{ tx("panel.notify.giftRequest").replace("{n}", String(n.count || 1)) }}</p>
              <p v-else-if="n.type === 'gift_approved'">{{ tx("panel.notify.giftApproved") }}</p>
              <p v-else-if="n.type === 'gift_rejected'">{{ tx("panel.notify.giftRejected") }}</p>
              <p v-else-if="n.type === 'gift_warn'">{{ tx("panel.notify.giftWarn") }}</p>
              <p v-else-if="n.type === 'profile_view'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.profileView") }}
              </p>
              <p v-else-if="n.type === 'badge'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.badgeEarned") }}
              </p>
              <p v-else-if="n.type === 'role_manager'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.roleManager") }}
              </p>
              <p v-else-if="n.type === 'role_senior'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.roleSenior") }}
              </p>
              <p v-else-if="n.type === 'role_user'">
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.roleUser") }}
              </p>
              <p v-else>
                <strong>{{ n.fromName }}</strong>
                {{ tx("panel.notify.friendAccepted") }}
              </p>
              <small class="pnb__time" :title="whenFull(n.createdAtMs)">{{
                when(n.createdAtMs)
              }}</small>
              <div v-if="canRespond(n)" class="pnb__actions">
                <button
                  type="button"
                  class="pnb__btn pnb__btn--ok"
                  :disabled="busyUid === n.fromUid"
                  @click="onAccept(n.fromUid, n.id)"
                >
                  <v-icon icon="mdi-check" size="15" />
                  {{ tx("panel.notify.accept") }}
                </button>
                <button
                  type="button"
                  class="pnb__btn"
                  :disabled="busyUid === n.fromUid"
                  @click="onDecline(n.fromUid, n.id)"
                >
                  <v-icon
                    :icon="n.isTest ? 'mdi-close' : 'mdi-account-remove-outline'"
                    size="15"
                  />
                  {{
                    n.isTest
                      ? tx("panel.notify.dismiss")
                      : tx("panel.notify.decline")
                  }}
                </button>
              </div>
            </div>
          </div>
          </li>
        </ul>

        <div v-if="!bellItems.length && !annPending.length" class="pnb__empty" role="status">
          <div class="pnb__empty-visual" aria-hidden="true">
            <span class="pnb__empty-ring" />
            <v-icon icon="mdi-bell-sleep-outline" size="34" />
          </div>
          <strong>{{
            notifications.length
              ? tx("panel.notify.caughtUpTitle")
              : tx("panel.notify.emptyTitle")
          }}</strong>
          <p>{{
            notifications.length
              ? tx("panel.notify.caughtUpLead")
              : tx("panel.notify.emptyLead")
          }}</p>
          <NuxtLink
            class="pnb__empty-link"
            to="/kesfet"
            @click="open = false"
          >
            <v-icon icon="mdi-compass-outline" size="15" />
            {{ tt("Keşfet’e git") }}
          </NuxtLink>
        </div>

      </div>
    </Transition>
  </div>
</template>

<style scoped>
.pnb {
  position: relative;
}

.pnb__trigger {
  position: relative;
  display: inline-flex;
  width: 2.25rem;
  height: 2.25rem;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  border-radius: 0.65rem;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  cursor: pointer;
}

.pnb--bar .pnb__trigger {
  border-color: rgba(148, 163, 184, 0.28);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.pnb__trigger--open,
.pnb__trigger:hover {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  color: var(--panel-accent, #69f0ae);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent);
}

.pnb__av--quiz {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #7c3aed, #db2777) !important;
  color: #fff !important;
}
.pnb__av--tok {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #f59e0b, #ea580c) !important;
  color: #fff !important;
}
.pnb__av--fin {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #16a34a, #0ea5e9) !important;
  color: #fff !important;
}
.pnb__quiz-cta.pnb__fin-cta {
  background: linear-gradient(135deg, #16a34a, #0ea5e9);
}
.pnb__av--price {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #fbbf24, #f472b6) !important;
  color: #0b0f19 !important;
}
.pnb__av--guide {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #66c0f4, #a78bfa) !important;
  color: #0b0f19 !important;
}
/* Rehber bildirimi: oyunun görseli sağda, yazının arkasına doğru kaybolur */
.pnb__item--bg {
  isolation: isolate;
  overflow: hidden;
}
.pnb__item--bg::after {
  content: "";
  position: absolute;
  z-index: -1;
  inset: 0 0 0 auto;
  width: 72%;
  background: var(--nbg) center / cover no-repeat;
  opacity: 0.42;
  /* Hafif bulanık ve koyu: yazı önde kalsın */
  filter: blur(2.5px) brightness(0.7) saturate(1.15);
  transform: scale(1.06);
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.55) 40%, #000 85%);
  mask-image: linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.55) 40%, #000 85%);
  pointer-events: none;
}
.pnb__item--bg .pnb__body {
  position: relative;
  text-shadow: 0 1px 2px rgb(0 0 0 / 0.85), 0 0 12px rgb(0 0 0 / 0.55);
}
.pnb__item--bg .pnb__body p {
  color: #fff;
  font-weight: 600;
}
:global(.panel-shell[data-theme="light"] .pnb__item--bg::after) {
  opacity: 0.22;
  filter: blur(2.5px) saturate(1.1);
}
:global(.panel-shell[data-theme="light"] .pnb__item--bg .pnb__body p) {
  color: inherit;
}
:global(.panel-shell[data-theme="light"] .pnb__item--bg .pnb__body) {
  text-shadow: none;
}
.pnb__av--recap {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #69f0ae, #22d3ee 50%, #a78bfa) !important;
  color: #04140c !important;
}
.pnb__quiz-cta.pnb__recap-cta {
  background: linear-gradient(135deg, #10b981, #6366f1);
}
.pnb__quiz-cta {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  width: fit-content;
  margin: 0.45rem 0 0.3rem;
  padding: 0.35rem 0.8rem;
  border-radius: 999px;
  background: linear-gradient(135deg, #7c3aed, #db2777);
  color: #fff;
  font-size: 0.78rem;
  font-weight: 700;
}
.pnb__badge {
  position: absolute;
  top: -0.25rem;
  right: -0.25rem;
  min-width: 1.05rem;
  height: 1.05rem;
  padding: 0 0.25rem;
  border-radius: 999px;
  background: var(--panel-accent, #69f0ae);
  color: color-mix(in srgb, #052e1c var(--gk), #fff);
  font-size: 0.62rem;
  font-weight: 900;
  line-height: 1.05rem;
  text-align: center;
}

.pnb__menu {
  position: absolute;
  top: calc(100% + 0.45rem);
  right: 0;
  z-index: 80;
  box-sizing: border-box;
  width: min(22.5rem, calc(100vw - 1.5rem));
  max-width: calc(100vw - 1.5rem);
  max-height: min(28rem, 70vh);
  overflow: auto;
  padding: 0.85rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, 0 18px 40px rgba(0, 0, 0, 0.18));
  color: var(--panel-text, #e8eef7);
}

/* Mobil: absolute + geniş menü sağa taşıyor — viewport’a sabitle */
@media (max-width: 720px) {
  .pnb__menu {
    position: fixed;
    top: calc(var(--panel-appbar-h, 3.65rem) + 0.35rem);
    left: max(0.75rem, env(safe-area-inset-left, 0px));
    right: max(0.75rem, env(safe-area-inset-right, 0px));
    width: auto;
    max-width: none;
    max-height: min(28rem, calc(100dvh - var(--panel-appbar-h, 3.65rem) - 1.5rem));
  }

  /* Keşfet nav (appbar yok) */
  .pnb--bar .pnb__menu {
    top: 4.25rem;
    max-height: min(28rem, calc(100dvh - 5.5rem));
  }
}

.pnb__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.pnb__head strong {
  display: block;
  font-size: 0.95rem;
  color: var(--panel-text, #e8eef7);
}

.pnb__head-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  justify-content: flex-end;
}

.pnb__ghost {
  border: 0;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font: inherit;
  font-size: 0.72rem;
  font-weight: 750;
  cursor: pointer;
  padding: 0.2rem 0.35rem;
}

.pnb__ghost--icon {
  display: inline-grid;
  place-items: center;
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  border-radius: 0.55rem;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.pnb__ghost--icon:hover:not(:disabled) {
  color: var(--panel-accent, #69f0ae);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
}

.pnb__spin {
  animation: pnb-spin 0.8s linear infinite;
}

@keyframes pnb-spin {
  to {
    transform: rotate(360deg);
  }
}

.pnb__ghost--accent {
  color: var(--panel-accent, #69f0ae);
}

.pnb__ghost:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.pnb__err {
  margin: 0.55rem 0 0;
  color: color-mix(in oklab, #dc2626 var(--ck), #ac2723);
  font-size: 0.78rem;
}

.pnb__list {
  list-style: none;
  margin: 0.75rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.pnb__item {
  position: relative;
  display: grid;
  grid-template-columns: 2.35rem minmax(0, 1fr);
  gap: 0.65rem;
  padding: 0.65rem;
  border-radius: 0.75rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.12));
  background: var(--panel-soft, #1a2333);
}

.pnb__item--ann {
  cursor: pointer;
  align-items: center;
}

.pnb__item--unread {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, var(--panel-soft, #1a2333));
}

.pnb__ann-ico {
  display: grid;
  place-items: center;
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 0.75rem;
  color: var(--ann-accent, #34d399);
  background: color-mix(in srgb, var(--ann-accent, #34d399) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--ann-accent, #34d399) 38%, transparent);
}

.pnb__ann-btn {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.pnb__ann-btn small {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--ann-accent, #34d399);
}

.pnb__ann-btn strong {
  font-size: 0.84rem;
  font-weight: 750;
  line-height: 1.3;
  color: var(--panel-text, #e8eef7);
}

.pnb__av {
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.12));
}

.pnb__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
  color: var(--panel-accent, #69f0ae);
  font-weight: 800;
}

.pnb__li {
  list-style: none;
}

.pnb__item--click {
  cursor: pointer;
}

.pnb__lcard {
  position: relative;
  display: block;
  overflow: hidden;
  border-radius: 0.9rem;
  border: 1px solid rgba(239, 68, 68, 0.35);
  background: color-mix(in srgb, #0b111c var(--dk), #fff);
  color: inherit;
  text-decoration: none;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.pnb__lcard:hover {
  border-color: rgba(239, 68, 68, 0.7);
  transform: translateY(-1px);
}

.pnb__lcard-media {
  position: relative;
  height: 5.4rem;
  overflow: hidden;
  background: radial-gradient(120% 120% at 0% 0%, rgba(239, 68, 68, 0.25), color-mix(in srgb, #0b111c var(--dk), #fff) 70%);
}

.pnb__lcard-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.pnb__lcard-media::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, color-mix(in srgb, rgba(11, 17, 28, 0) var(--dk), rgb(255 255 255 / 0)) 35%, color-mix(in srgb, #0b111c var(--dk), #fff) 100%);
}

.pnb__lcard-ph {
  display: grid;
  place-items: center;
  height: 100%;
  color: rgb(var(--ink) / calc(0.35 + var(--ia)));
}

.pnb__lcard-live {
  position: absolute;
  z-index: 1;
  top: 0.5rem;
  left: 0.5rem;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  color: #fff;
  background: rgba(220, 38, 38, 0.92);
  box-shadow: 0 4px 14px rgba(220, 38, 38, 0.35);
}

.pnb__lcard-live .pnb__live-dot {
  background: #fff;
}

.pnb__lcard-plat {
  position: absolute;
  z-index: 1;
  top: 0.5rem;
  right: 0.55rem;
  color: rgb(var(--ink) / calc(0.85 + var(--ia)));
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.6));
}

.pnb__lcard-body {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  gap: 0.6rem;
  margin-top: -1.4rem;
  padding: 0 0.75rem 0.7rem;
}

.pnb__lcard-av {
  flex: 0 0 auto;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 50%;
  object-fit: cover;
  border: 2px solid #ef4444;
  box-shadow: 0 0 0 3px #0b111c;
  display: grid;
  place-items: center;
  font-weight: 800;
}

.pnb__lcard-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.3;
}

.pnb__lcard-copy p {
  margin: 0;
  font-size: 0.74rem;
  color: rgb(var(--ink) / calc(0.7 + var(--ia)));
}

.pnb__lcard-copy p strong {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.pnb__lcard-game {
  overflow: hidden;
  font-size: 0.86rem;
  font-weight: 850;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}

.pnb__lcard-copy small {
  font-size: 0.66rem;
  color: rgb(var(--ink) / calc(0.45 + var(--ia)));
}

.pnb__live-game {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: 0.15rem;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  font-weight: 800;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.35);
  text-decoration: none;
}

.pnb__live-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6);
  animation: pnb-live-pulse 1.6s ease-out infinite;
}

@keyframes pnb-live-pulse {
  0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6); }
  70% { box-shadow: 0 0 0 6px rgba(239, 68, 68, 0); }
  100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
}

.pnb__body p {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.4;
  color: var(--panel-text, #e8eef7);
}

.pnb__time {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.7rem;
  font-weight: 650;
  color: var(--panel-muted, #64748b);
}

.pnb__body em {
  font-style: normal;
  color: var(--panel-muted, #64748b);
}

.pnb__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.5rem;
}

.pnb__av-wrap {
  position: relative;
  width: 2.35rem;
  height: 2.35rem;
}

.pnb__unread {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  width: 0.48rem;
  height: 0.48rem;
  border-radius: 999px;
  background: #3b82f6;
  box-shadow:
    0 0 0 3px rgba(59, 130, 246, 0.2),
    0 0 0 2px var(--panel-card, #0c1220);
  pointer-events: none;
}

.pnb__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.28rem;
  min-height: 1.85rem;
  padding: 0.25rem 0.65rem;
  border-radius: 0.55rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.74rem;
  font-weight: 750;
  cursor: pointer;
}

.pnb__center-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.3rem 0.6rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
  color: var(--panel-accent, #69f0ae);
  text-decoration: none;
  font-size: 0.72rem;
  font-weight: 800;
  white-space: nowrap;
}

.pnb__center-link:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
}

.pnb__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.pnb__btn--ok {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.pnb__empty {
  margin: 0.85rem 0 0.15rem;
  padding: 1.35rem 0.85rem 1.15rem;
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.4rem;
  border: 0;
  background: transparent;
}

.pnb__empty-visual {
  position: relative;
  width: 3.6rem;
  height: 3.6rem;
  display: grid;
  place-items: center;
  margin-bottom: 0.35rem;
  color: var(--panel-accent, #69f0ae);
}

.pnb__empty-ring {
  position: absolute;
  inset: 0;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 30%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
  animation: pnb-soft 2.4s ease-in-out infinite;
}

.pnb__empty-visual .v-icon {
  position: relative;
  z-index: 1;
}

.pnb__empty strong {
  color: var(--panel-text, #e8eef7);
  font-size: 0.92rem;
  font-weight: 850;
}

.pnb__empty p {
  margin: 0;
  max-width: 15rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
  line-height: 1.45;
  font-weight: 600;
}

.pnb__empty-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.45rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  text-decoration: none;
  font-size: 0.76rem;
  font-weight: 750;
  color: var(--panel-accent, #69f0ae);
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
}

.pnb__empty-link:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
}

@keyframes pnb-soft {
  0%,
  100% {
    transform: scale(1);
    opacity: 1;
  }
  50% {
    transform: scale(1.06);
    opacity: 0.7;
  }
}

.pnb-pop-enter-active,
.pnb-pop-leave-active {
  transition: opacity 0.14s ease, transform 0.14s ease;
}

.pnb-pop-enter-from,
.pnb-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.pnb__sug-msg {
  margin: 0.25rem 0 0;
  padding: 0.4rem 0.6rem;
  border-radius: 0.6rem;
  background: color-mix(in srgb, rgb(52 211 153 / 0.1) var(--gk), rgb(37 99 235 / 0.1));
  border: 1px solid color-mix(in srgb, rgb(52 211 153 / 0.25) var(--gk), rgb(37 99 235 / 0.25));
  font-size: 0.8rem;
  color: color-mix(in oklab, #a7f3d0 var(--gk), var(--gt));
}
.pnb__sug-snip {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.72rem;
  font-style: italic;
  opacity: 0.7;
}
</style>
