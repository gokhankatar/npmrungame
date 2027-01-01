<script setup lang="ts">
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { formatNotifFull, formatNotifTime } from "~/utils/social/notifTime";
import { formatReleaseDate } from "~/utils/games/upcomingGames";
import { priceText } from "~/utils/radar/priceAlert";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx, locale } = useAppLocale();
const {
  notifications,
  incomingRequests,
  unreadCount,
  loading,
  busyUid,
  pollError,
  refresh,
  acceptFriend,
  declineFriend,
  markRead,
  markAllRead,
  dismissNotification,
  deleteReadNotifications,
} = useFriendInbox();

useSeoMeta({
  title: () => `${tx("panel.notify.centerTitle")} | npmrungame`,
  robots: "noindex, nofollow",
});

type Filter = "all" | "unread" | "read";
const filter = ref<Filter>("all");

const readCount = computed(
  () => notifications.value.filter((n) => n.read).length
);

const FILTERS = [
  { id: "all", icon: "mdi-bell-outline", label: "panel.notify.filterAll" },
  {
    id: "unread",
    icon: "mdi-email-outline",
    label: "panel.notify.filterUnread",
  },
  {
    id: "read",
    icon: "mdi-email-open-outline",
    label: "panel.notify.filterRead",
  },
] as const;

function filterCount(id: Filter) {
  if (id === "unread") return allItems.value.filter((n) => !n.read).length;
  if (id === "read") return allItems.value.filter((n) => n.read).length;
  return allItems.value.length;
}

type Notif = (typeof notifications.value)[number];
const allItems = computed<Notif[]>(() => notifications.value);

const filtered = computed(() => {
  if (filter.value === "unread") {
    return allItems.value.filter((n) => !n.read);
  }
  if (filter.value === "read") {
    return allItems.value.filter((n) => n.read);
  }
  return allItems.value;
});

async function readOne(id: string) {
  await markRead(id);
}

/**
 * Satıra tıklayınca otomatik okundu (yanıt bekleyen arkadaşlık isteği hariç).
 * Butonlar / onay kutusu kendi işini yapar; rozet ve profil ziyareti ilgili sayfaya gider.
 */
function onItemTap(n: Notif, ev: MouseEvent) {
  const t = ev.target as HTMLElement | null;
  if (t?.closest("button")) return;
  if (!n.read && !canRespond(n)) void readOne(n.id);
  if (t?.closest("a")) return;
  if (n.type === "badge") void navigateTo("/dashboard/rozetler");
  else if (n.type === "quiz_invite") void navigateTo("/dashboard/quiz");
  else if (n.type === "finished_sync") void navigateTo("/dashboard");
  else if (n.type === "year_recap") void navigateTo("/dashboard/yil-ozeti");
  else if (n.type === "gift_request") void navigateTo("/dashboard/kampanya-yonetimi");
  else if (n.type === "gift_result" || n.type === "gift_invite" || n.type === "gift_approved" || n.type === "gift_rejected" || n.type === "gift_warn") void navigateTo("/dashboard/oyun-hediyesi");
  else if (n.type === "guide_review" || n.type === "guide_video") void navigateTo("/dashboard/oyun-rehberleri");
  else if (n.type === "forum_review") void navigateTo("/dashboard/forum-yonetimi");
  else if (n.type === "link_claim") void navigateTo("/dashboard/jeton-talepleri");
  else if (n.type === "translate_request") void navigateTo("/dashboard/oyun-cevirisi");
  else if (n.type === "translate_ok" || n.type === "translate_no") void navigateTo("/turkce-altyazi");
  else if (n.type === "tokens") void navigateTo(n.games?.length ? "/dashboard/rozetler#jeton" : "/dashboard/ne-oynasam");
  else if (n.type === "price_drop" || n.type === "release_date") void navigateTo("/dashboard/radar");
  else if (n.type === "guide_ready") void navigateTo(`/oyun-rehberi/${encodeURIComponent(n.slug || "")}`);
  else if (n.type === "pixel_duel" || n.type === "pixel_result") void navigateTo(`/dashboard/piksel-avi?duel=${encodeURIComponent(n.duelId || "")}`);
  else if (n.type === "profile_view" || n.type === "friend_accepted") void navigateTo(`/oyuncu/${n.fromUid}`);
}

function onLiveClick(n: Notif) {
  if (!n.read) void readOne(n.id);
  void navigateTo(`/oyuncu/${n.fromUid}`);
}

async function removeOne(id: string) {
  await dismissNotification(id);
}

const emptyTitle = computed(() => {
  if (filter.value === "unread" && notifications.value.length) {
    return tx("panel.notify.caughtUpTitle");
  }
  if (filter.value === "read") return tx("panel.notify.emptyReadTitle");
  return tx("panel.notify.emptyTitle");
});

const emptyLead = computed(() =>
  filter.value === "unread" && notifications.value.length
    ? tx("panel.notify.caughtUpLead")
    : tx("panel.notify.emptyLead")
);

/** Arkadaşlık isteğine hâlâ yanıt verilebilir mi? (kabul edilmişse butonlar çıkmaz) */
function canRespond(n: (typeof notifications.value)[number]) {
  if (n.type !== "friend_request" || n.resolved) return false;
  if (n.isTest) return true;
  return incomingRequests.value.some((r) => r.otherUid === n.fromUid);
}

const when = (ms: number) => formatNotifTime(ms, locale.value as "tr" | "en");
const whenFull = (ms: number) =>
  formatNotifFull(ms, locale.value as "tr" | "en");

async function onAccept(fromUid: string, id: string) {
  if (fromUid === "test_user") {
    await dismissNotification(id);
    return;
  }
  await acceptFriend(fromUid);
  await markRead(id);
}

async function onDecline(fromUid: string, id: string) {
  if (fromUid === "test_user") {
    await dismissNotification(id);
    return;
  }
  await declineFriend(fromUid);
}

/** Yalnızca "Okunmuş" sekmesinde: okunmuş bildirimleri toplu sil */
async function onDeleteRead() {
  if (!readCount.value) return;
  if (!window.confirm(tx("panel.notify.deleteReadConfirm"))) return;
  await deleteReadNotifications();
}

// ---- çoklu seçim
const selected = ref<Set<string>>(new Set());
const selectedCount = computed(
  () => filtered.value.filter((n) => selected.value.has(n.id)).length
);
const allSelected = computed(
  () => filtered.value.length > 0 && selectedCount.value === filtered.value.length
);
const selectedUnread = computed(() =>
  filtered.value.filter((n) => selected.value.has(n.id) && !n.read)
);

function toggleSelect(id: string) {
  const next = new Set(selected.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selected.value = next;
}

function toggleSelectAll() {
  selected.value = allSelected.value
    ? new Set()
    : new Set(filtered.value.map((n) => n.id));
}

function clearSelection() {
  selected.value = new Set();
}

watch(filter, clearSelection);

const bulkBusy = ref(false);

async function onBulkRead() {
  if (!selectedUnread.value.length) return;
  bulkBusy.value = true;
  try {
    await Promise.all(selectedUnread.value.map((n) => readOne(n.id)));
    clearSelection();
  } finally {
    bulkBusy.value = false;
  }
}

async function onBulkDelete() {
  const ids = filtered.value.filter((n) => selected.value.has(n.id)).map((n) => n.id);
  if (!ids.length) return;
  if (!window.confirm(tx("panel.notify.bulkDeleteConfirm").replace("{n}", String(ids.length)))) {
    return;
  }
  bulkBusy.value = true;
  try {
    for (const id of ids) await removeOne(id);
    clearSelection();
  } finally {
    bulkBusy.value = false;
  }
}

const PLATFORM_ICON: Record<string, string> = {
  steam: "mdi-steam",
  psn: "mdi-sony-playstation",
  xbox: "mdi-microsoft-xbox",
};

function notifText(n: (typeof notifications.value)[number]) {
  switch (n.type) {
    case "friend_request":
      return tx("panel.notify.friendRequest");
    case "role_manager":
      return tx("panel.notify.roleManager");
    case "role_senior":
      return tx("panel.notify.roleSenior");
    case "role_user":
      return tx("panel.notify.roleUser");
    case "friend_live":
      return tx("panel.notify.friendLiveShort");
    case "badge":
      return tx("panel.notify.badgeEarned");
    case "quiz_invite":
      return tx("panel.notify.quizInviteText");
    case "profile_view":
      return tx("panel.notify.profileView");
    case "suggestion_reply":
      return tx("panel.notify.suggestionReply");
    case "finished_sync":
      return tx("panel.notify.finishedSyncText").replace("{n}", String(n.count || ""));
    case "year_recap":
      return tx("panel.notify.recapText").replace("{n}", String(n.count || ""));
    case "guide_review":
      return tx("panel.notify.guideReview").replace("{game}", n.game || "");
    case "guide_ready":
      return tx("panel.notify.guideReady").replace("{game}", n.game || "");
    case "guide_video":
      return tx("panel.notify.guideVideo").replace("{game}", n.game || "");
    case "price_drop":
      return tx(n.low ? "panel.notify.priceLow" : "panel.notify.priceCut")
        .replace("{game}", n.game || "")
        .replace("{shop}", n.shop || "Steam")
        .replace("{price}", n.price ? priceText(n.price, n.currency ?? null, locale.value === "en") : "")
        .replace("{cut}", String(n.cut || ""));
    case "release_date":
      return tx(n.moved ? "panel.notify.releaseMoved" : "panel.notify.releaseSet")
        .replace("{game}", n.game || "")
        .replace("{date}", n.date ? formatReleaseDate(n.date) : "");
    case "forum_review":
      return tx("panel.notify.forumReview");
    case "link_claim":
      return tx("panel.notify.linkClaim").replace("{game}", n.game || "");
    case "translate_request":
      return tx("panel.notify.translateRequest").replace("{game}", n.game || "");
    case "translate_ok":
      return tx("panel.notify.translateOk").replace("{game}", n.game || "");
    case "translate_no":
      return tx("panel.notify.translateNo").replace("{game}", n.game || "");
    case "tokens":
      return tx(n.games?.length ? "panel.notify.linkTokens" : "panel.notify.tokens").replace("{n}", String(n.count || 1)).replace("{p}", (n.games || []).join(", "));
    case "pixel_duel":
      return tx("panel.notify.pixelDuel");
    case "pixel_result":
      return tx("panel.notify.pixelResult").replace("{n}", String(n.count || 1));
    case "gift_invite":
      return tx("panel.notify.giftInvite");
    case "gift_request":
      return tx("panel.notify.giftRequest").replace("{n}", String(n.count || 1));
    case "gift_approved":
      return tx("panel.notify.giftApproved");
    case "gift_rejected":
      return tx("panel.notify.giftRejected");
    case "gift_warn":
      return tx("panel.notify.giftWarn");
    case "gift_result":
      return tx(n.fromUid ? "panel.notify.giftWinner" : "panel.notify.giftNoWinner").replace("{n}", String(n.count || 0));
    default:
      return tx("panel.notify.friendAccepted");
  }
}

onMounted(() => {
  void refresh();
});
</script>

<template>
  <div class="ncenter">
    <header class="ncenter__head">
      <div>
        <PanelPageTitle :text="tx('panel.notify.centerTitle')" />
        <p class="ncenter__lead">{{ tx("panel.notify.centerLead") }}</p>
      </div>
      <div class="ncenter__head-actions">
        <button
          type="button"
          class="ncenter__btn ncenter__btn--ghost"
          :disabled="loading"
          @click="refresh"
        >
          <v-icon icon="mdi-refresh" size="16" />
          {{ tx("panel.notify.refresh") }}
        </button>
        <button
          v-if="unreadCount"
          type="button"
          class="ncenter__btn ncenter__btn--ghost"
          @click="markAllRead"
        >
          <v-icon icon="mdi-email-check-outline" size="16" />
          {{ tx("panel.notify.markAll") }}
          <span class="ncenter__count">{{ unreadCount }}</span>
        </button>
      </div>
    </header>

    <p v-if="pollError" class="ncenter__err">{{ pollError }}</p>

    <div class="ncenter__toolbar">
      <div class="ncenter__seg" role="tablist">
        <button
          v-for="f in FILTERS"
          :key="f.id"
          type="button"
          role="tab"
          class="ncenter__seg-btn"
          :class="{ 'ncenter__seg-btn--on': filter === f.id }"
          :aria-selected="filter === f.id"
          @click="filter = f.id"
        >
          <v-icon :icon="f.icon" size="16" />
          <span class="ncenter__seg-label">{{ tx(f.label) }}</span>
          <em>{{ filterCount(f.id) }}</em>
        </button>
      </div>

      <button
        v-if="filter === 'read' && readCount"
        type="button"
        class="ncenter__btn ncenter__btn--danger"
        @click="onDeleteRead"
      >
        <v-icon icon="mdi-delete-sweep-outline" size="16" />
        {{ tx("panel.notify.deleteAll") }}
      </button>
    </div>

    <div v-if="filtered.length" class="ncenter__bulk" :data-active="selectedCount > 0">
      <button
        type="button"
        class="ncenter__check"
        :data-on="allSelected"
        :data-partial="selectedCount > 0 && !allSelected"
        :aria-label="tx('panel.notify.selectAll')"
        @click="toggleSelectAll"
      >
        <v-icon
          :icon="allSelected ? 'mdi-check' : selectedCount ? 'mdi-minus' : ''"
          size="14"
        />
      </button>
      <span class="ncenter__bulk-label">
        {{
          selectedCount
            ? tx("panel.notify.selectedN").replace("{n}", String(selectedCount))
            : tx("panel.notify.selectAll")
        }}
      </span>
      <template v-if="selectedCount">
        <button
          type="button"
          class="ncenter__ibtn"
          :disabled="bulkBusy || !selectedUnread.length"
          :title="tx('panel.notify.markOne')"
          :aria-label="tx('panel.notify.markOne')"
          @click="onBulkRead"
        >
          <v-icon icon="mdi-email-open-outline" size="18" />
        </button>
        <button
          type="button"
          class="ncenter__ibtn ncenter__ibtn--danger"
          :disabled="bulkBusy"
          :title="tx('panel.notify.delete')"
          :aria-label="tx('panel.notify.delete')"
          @click="onBulkDelete"
        >
          <v-icon icon="mdi-delete-outline" size="18" />
        </button>
        <button
          type="button"
          class="ncenter__ibtn"
          :title="tx('panel.notify.clearSelection')"
          :aria-label="tx('panel.notify.clearSelection')"
          @click="clearSelection"
        >
          <v-icon icon="mdi-close" size="18" />
        </button>
      </template>
    </div>

    <div v-if="loading && !notifications.length" class="ncenter__loading">
      <v-progress-circular
        indeterminate
        color="success"
        size="32"
        width="3"
      />
      <span>{{ tx("panel.notify.refresh") }}…</span>
    </div>

    <div v-else-if="!filtered.length" class="ncenter__empty" role="status">
      <div class="ncenter__empty-ico" aria-hidden="true">
        <v-icon icon="mdi-bell-sleep-outline" size="42" />
      </div>
      <h2>{{ emptyTitle }}</h2>
      <p>{{ emptyLead }}</p>
      <NuxtLink to="/kesfet" class="ncenter__empty-link">
        <v-icon icon="mdi-compass-outline" size="16" />
        {{ tt("Keşfet’e git") }}
      </NuxtLink>
    </div>

    <ul v-else class="ncenter__list">
      <li
        v-for="n in filtered"
        :key="n.id"
        class="ncenter__item"
        :class="{
          'ncenter__item--unread': !n.read,
          'ncenter__item--sel': selected.has(n.id),
        }"
        :data-type="n.type"
        @click="onItemTap(n, $event)"
        :style="(n.type === 'friend_live' || n.type === 'guide_review' || n.type === 'guide_ready' || n.type === 'guide_video' || n.type === 'price_drop' || n.type === 'release_date') && n.gameImage ? { '--nbg': `url(${n.gameImage})` } : undefined"
      >
        <button
          type="button"
          class="ncenter__check"
          :data-on="selected.has(n.id)"
          :aria-label="tx('panel.notify.select')"
          @click="toggleSelect(n.id)"
        >
          <v-icon :icon="selected.has(n.id) ? 'mdi-check' : ''" size="14" />
        </button>

        <div class="ncenter__av-wrap">
          <NuxtLink
            v-if="n.type === 'badge' && n.badgeId"
            to="/dashboard/rozetler"
            :aria-label="n.fromName"
          >
            <BadgeMedal :id="n.badgeId" :t="n.tier || 1" :size="40" />
          </NuxtLink>
          <span v-else-if="n.type === 'quiz_invite'" class="ncenter__av ncenter__av--quiz">
            <v-icon icon="mdi-head-question-outline" size="22" />
          </span>
          <span v-else-if="n.type === 'guide_review' || n.type === 'guide_ready' || n.type === 'guide_video'" class="ncenter__av ncenter__av--guide">
            <v-icon icon="mdi-book-open-variant" size="20" />
          </span>
          <span v-else-if="n.type === 'tokens'" class="ncenter__av ncenter__av--tok">
            <v-icon icon="mdi-gift-outline" size="22" />
          </span>
          <span v-else-if="n.type === 'price_drop'" class="ncenter__av ncenter__av--price">
            <v-icon icon="mdi-tag-heart-outline" size="20" />
          </span>
          <span v-else-if="n.type === 'release_date'" class="ncenter__av ncenter__av--price">
            <v-icon icon="mdi-calendar-star" size="20" />
          </span>
          <span v-else-if="n.type === 'year_recap'" class="ncenter__av ncenter__av--recap">
            <v-icon icon="mdi-movie-open-star-outline" size="20" />
          </span>
          <span v-else-if="n.type === 'finished_sync'" class="ncenter__av ncenter__av--fin">
            <v-icon icon="mdi-flag-checkered" size="22" />
          </span>
          <img
            v-else-if="n.fromPhoto"
            :src="n.fromPhoto"
            alt=""
            class="ncenter__av"
          />
          <span v-else class="ncenter__av ncenter__av--fb">{{
            n.fromName.slice(0, 1)
          }}</span>
        </div>

        <div class="ncenter__body">
          <div class="ncenter__row">
            <p>
              <strong>{{ n.type === "quiz_invite" ? tx("panel.notify.quizInviteTitle") : n.type === "finished_sync" ? tx("panel.notify.finishedSyncTitle") : n.type === "year_recap" ? tx("panel.notify.recapTitle") : n.type === "price_drop" ? tx("panel.notify.priceTitle") : n.type === "release_date" ? tx("panel.notify.releaseTitle") : n.fromName }}</strong>
              <span class="ncenter__txt">{{ notifText(n) }}</span>
              <em v-if="n.isTest"> (test)</em>
            </p>
            <time :title="whenFull(n.createdAtMs)">{{
              when(n.createdAtMs)
            }}</time>
          </div>

          <NuxtLink
            v-if="n.type === 'friend_live'"
            :to="`/oyuncu/${n.fromUid}`"
            class="ncenter__live"
            @click.prevent="onLiveClick(n)"
          >
            <v-icon
              v-if="n.platform"
              :icon="PLATFORM_ICON[n.platform]"
              size="15"
              class="ncenter__live-plat"
            />
            <strong>{{ n.game }}</strong>
          </NuxtLink>

          <div
            v-if="canRespond(n) || (n.type === 'friend_request' && n.resolved)"
            class="ncenter__actions"
          >
              <span
                v-if="n.type === 'friend_request' && n.resolved"
                class="ncenter__tag"
              >
                <v-icon icon="mdi-check-circle-outline" size="14" />
                {{ tx("panel.notify.accepted") }}
              </span>
              <template v-if="canRespond(n)">
                <button
                  type="button"
                  class="ncenter__btn ncenter__btn--ok"
                  :disabled="busyUid === n.fromUid"
                  @click="onAccept(n.fromUid, n.id)"
                >
                  <v-icon icon="mdi-check" size="16" />
                  {{ tx("panel.notify.accept") }}
                </button>
                <button
                  type="button"
                  class="ncenter__btn"
                  :disabled="busyUid === n.fromUid"
                  @click="onDecline(n.fromUid, n.id)"
                >
                  <v-icon
                    :icon="
                      n.isTest ? 'mdi-close' : 'mdi-account-remove-outline'
                    "
                    size="16"
                  />
                  {{
                    n.isTest
                      ? tx("panel.notify.dismiss")
                      : tx("panel.notify.decline")
                  }}
                </button>
              </template>
          </div>
          <div class="ncenter__icons">
              <button
                v-if="!n.read"
                type="button"
                class="ncenter__ibtn"
                :title="tx('panel.notify.markOne')"
                :aria-label="tx('panel.notify.markOne')"
                @click="readOne(n.id)"
              >
                <v-icon icon="mdi-email-open-outline" size="18" />
              </button>
              <button
                type="button"
                class="ncenter__ibtn ncenter__ibtn--danger"
                :title="tx('panel.notify.delete')"
                :aria-label="tx('panel.notify.delete')"
                @click="removeOne(n.id)"
              >
                <v-icon icon="mdi-delete-outline" size="18" />
              </button>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ncenter__av--price {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #fbbf24, #f472b6) !important;
  color: #0b0f19 !important;
}
.ncenter__av--guide {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #66c0f4, #a78bfa) !important;
  color: #0b0f19 !important;
}
.ncenter__av--recap {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #69f0ae, #22d3ee 50%, #a78bfa) !important;
  color: #04140c !important;
}
.ncenter__av--fin {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #16a34a, #0ea5e9) !important;
  color: #fff !important;
}
.ncenter__av--tok {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #f59e0b, #ea580c);
  color: #fff;
}
.ncenter__av--quiz {
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #7c3aed, #db2777) !important;
  color: #fff !important;
}
.ncenter {
  width: 100%;
  max-width: max(64rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
  box-sizing: border-box;
}

.ncenter__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
}

.ncenter__lead {
  margin: 0.4rem 0 0;
  max-width: 36rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  line-height: 1.45;
}

.ncenter__head-actions,
.ncenter__toolbar,
.ncenter__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}

.ncenter__toolbar {
  justify-content: space-between;
  margin-bottom: 1rem;
}

/* Buton grubu: Tümü / Okunmamış / Okunmuş */
.ncenter__seg {
  display: inline-flex;
  max-width: 100%;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-soft, #1a2333);
  overflow: hidden;
}

.ncenter__seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.3rem;
  padding: 0.3rem 0.85rem;
  border: 0;
  border-right: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.ncenter__seg-btn:first-child {
  padding-left: 1.1rem;
}

.ncenter__seg-btn:last-child {
  border-right: 0;
  padding-right: 1.1rem;
}

.ncenter__seg-btn:hover {
  color: var(--panel-text, #e8eef7);
}

.ncenter__seg-btn em {
  font-style: normal;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  background: color-mix(in srgb, currentColor 14%, transparent);
}

.ncenter__seg-btn--on {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
  color: var(--panel-accent, #69f0ae);
}

@media (max-width: 520px) {
  .ncenter__seg {
    width: 100%;
  }

  .ncenter__seg-btn {
    flex: 1;
    padding-inline: 0.4rem;
    gap: 0.3rem;
  }
}

.ncenter__tag {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 2.15rem;
  padding: 0 0.7rem;
  border-radius: 0.7rem;
  font-size: 0.78rem;
  font-weight: 750;
  color: var(--panel-accent, #69f0ae);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
}

.ncenter__btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.15rem;
  padding: 0.35rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
}

.ncenter__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.ncenter__btn--ghost {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.ncenter__btn--ok {
  border-color: rgba(52, 211, 153, 0.45);
  background: rgba(52, 211, 153, 0.14);
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252);
}

.ncenter__btn--danger {
  border-color: rgba(248, 113, 113, 0.4);
  background: rgba(248, 113, 113, 0.12);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}

.ncenter__btn--danger-ghost {
  border-color: rgba(248, 113, 113, 0.28);
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
}

.ncenter__count {
  display: inline-flex;
  min-width: 1.15rem;
  justify-content: center;
  padding: 0 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.22) var(--gk), rgb(37 99 235 / 0.22));
  font-size: 0.7rem;
  font-weight: 900;
}

.ncenter__err {
  margin: 0 0 0.85rem;
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  font-weight: 650;
}

.ncenter__loading,
.ncenter__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.55rem;
  min-height: min(42vh, 22rem);
  text-align: center;
  color: var(--panel-muted, #94a3b8);
  border-radius: 1.1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background:
    radial-gradient(
      70% 55% at 50% 20%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
      transparent 70%
    ),
    var(--panel-card, #0c1220);
}

.ncenter__empty-ico {
  display: grid;
  place-items: center;
  width: 4.2rem;
  height: 4.2rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
  margin-bottom: 0.25rem;
}

.ncenter__empty h2 {
  margin: 0;
  color: var(--panel-text, #e8eef7);
  font-size: 1.25rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.ncenter__empty p {
  margin: 0;
  max-width: 24rem;
  font-size: 0.9rem;
  line-height: 1.5;
}

.ncenter__empty-link {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-top: 0.55rem;
  padding: 0.5rem 0.9rem;
  border-radius: 999px;
  text-decoration: none;
  font-size: 0.84rem;
  font-weight: 750;
  color: var(--panel-accent, #69f0ae);
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
}

.ncenter__empty-link:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 18%, transparent);
}

.ncenter__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.7rem;
}

.ncenter__item {
  position: relative;
  display: grid;
  grid-template-columns: 1.3rem 3rem minmax(0, 1fr);
  align-items: start;
  gap: 0.85rem;
  padding: 0.8rem 0.85rem 0.8rem 1rem;
  overflow: hidden;
  isolation: isolate;
  transition: border-color 0.15s ease, background 0.15s ease;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.ncenter__item::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: transparent;
}

.ncenter__item--unread {
  background:
    linear-gradient(
      90deg,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 9%, transparent),
      transparent 45%
    ),
    var(--panel-card, #0c1220);
}

.ncenter__item--unread::before {
  background: var(--panel-accent, #69f0ae);
  box-shadow: 0 0 12px color-mix(in srgb, var(--panel-accent, #69f0ae) 60%, transparent);
}

.ncenter__item--unread[data-type="friend_live"]::before {
  background: #ef4444;
  box-shadow: 0 0 12px rgba(239, 68, 68, 0.55);
}

.ncenter__item--sel {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
}

.ncenter__check {
  display: grid;
  place-items: center;
  width: 1.15rem;
  height: 1.15rem;
  margin-top: 0.7rem;
  padding: 0;
  border-radius: 0.35rem;
  border: 1.5px solid rgba(148, 163, 184, 0.45);
  background: transparent;
  color: #0b111c;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease;
}

.ncenter__check:hover {
  border-color: var(--panel-accent, #69f0ae);
}

.ncenter__check[data-on="true"],
.ncenter__check[data-partial="true"] {
  border-color: var(--panel-accent, #69f0ae);
  background: var(--panel-accent, #69f0ae);
}

.ncenter__bulk {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 2.6rem;
  margin: -0.25rem 0 0.7rem;
  padding: 0.3rem 0.6rem 0.3rem 1rem;
  border-radius: 0.85rem;
  border: 1px solid transparent;
}

.ncenter__bulk .ncenter__check {
  margin-top: 0;
}

.ncenter__bulk[data-active="true"] {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 8%, transparent);
}

.ncenter__bulk-label {
  flex: 1;
  font-size: 0.8rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.ncenter__bulk[data-active="true"] .ncenter__bulk-label {
  color: var(--panel-accent, #69f0ae);
}

.ncenter__ibtn {
  display: grid;
  place-items: center;
  width: 2.1rem;
  height: 2.1rem;
  padding: 0;
  border-radius: 0.6rem;
  border: 1px solid transparent;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  cursor: pointer;
  transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
}

.ncenter__ibtn:hover:not(:disabled) {
  color: var(--panel-text, #e8eef7);
  background: var(--panel-soft, #1a2333);
  border-color: var(--panel-border, rgb(15 23 42 / 0.16));
}

.ncenter__ibtn--danger:hover:not(:disabled) {
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
  background: rgba(248, 113, 113, 0.1);
  border-color: rgba(248, 113, 113, 0.3);
}

.ncenter__ibtn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.ncenter__foot {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

.ncenter__icons {
  position: absolute;
  z-index: 2;
  right: 0.85rem;
  bottom: 0.55rem;
  display: flex;
  gap: 0.1rem;
}

/* Sil / okundu ikonları yalnız kartın üzerine gelince (dokunmatikte hep açık) */
@media (hover: hover) {
  .ncenter__icons {
    opacity: 0;
    transform: translateY(2px);
    transition: opacity 0.15s ease, transform 0.15s ease;
  }

  .ncenter__item:hover .ncenter__icons,
  .ncenter__item:focus-within .ncenter__icons {
    opacity: 1;
    transform: none;
  }
}

.ncenter__item[data-type="friend_live"]::after,
.ncenter__item[data-type="guide_review"]::after,
.ncenter__item[data-type="guide_ready"]::after,
.ncenter__item[data-type="guide_video"]::after,
.ncenter__item[data-type="price_drop"]::after,
.ncenter__item[data-type="release_date"]::after {
  content: "";
  position: absolute;
  z-index: -1;
  inset: 0 0 0 auto;
  width: min(60%, 26rem);
  background-image: var(--nbg, none);
  background-size: cover;
  background-position: center;
  opacity: 0.5;
  /* Hafif bulanık ve koyu: yazı önde kalsın */
  filter: blur(2.5px) brightness(0.72) saturate(1.15);
  transform: scale(1.05);
  -webkit-mask-image: linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.6) 35%, #000 75%);
  mask-image: linear-gradient(90deg, transparent 0%, rgba(0, 0, 0, 0.6) 35%, #000 75%);
  pointer-events: none;
}

.ncenter__item[data-type="friend_live"] {
  border-color: rgba(239, 68, 68, 0.28);
}

.ncenter__txt {
  margin-left: 0.3rem;
  color: var(--panel-muted, #cbd5e1);
}
/* Görselli bildirimde yazı önde */
.ncenter__item[data-type="friend_live"] .ncenter__txt,
.ncenter__item[data-type^="guide_"] .ncenter__txt {
  color: #fff;
  font-weight: 600;
  text-shadow: 0 1px 2px rgb(0 0 0 / 0.85), 0 0 12px rgb(0 0 0 / 0.55);
}
:global(.panel-shell[data-theme="light"] .ncenter__item[data-type^="guide_"] .ncenter__txt),
:global(.panel-shell[data-theme="light"] .ncenter__item[data-type="friend_live"] .ncenter__txt) {
  color: inherit;
  text-shadow: none;
}

.ncenter__live {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  max-width: calc(100% - 5.5rem);
  margin-top: 0.3rem;
  color: inherit;
  text-decoration: none;
}

.ncenter__live strong {
  overflow: hidden;
  font-size: 0.95rem;
  font-weight: 850;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
  text-shadow: 0 1px 6px rgb(0 0 0 / calc(0.7 * var(--sh)));
}

.ncenter__live:hover strong {
  text-decoration: underline;
}

.ncenter__live-plat {
  color: rgb(var(--ink) / calc(0.75 + var(--ia)));
}

.ncenter__live-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  align-self: flex-start;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  font-size: 0.6rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  color: #fff;
  background: rgba(220, 38, 38, 0.9);
}

.ncenter__live-badge .ncenter__live-dot {
  background: #fff;
}

@media (max-width: 520px) {
  .ncenter__item {
    grid-template-columns: 1.2rem 2.4rem minmax(0, 1fr);
    gap: 0.6rem;
  }
  .ncenter__item .ncenter__av-wrap,
  .ncenter__item .ncenter__av {
    width: 2.4rem;
    height: 2.4rem;
  }
}

.ncenter__av-wrap {
  position: relative;
  width: 3rem;
  height: 3rem;
}

.ncenter__av {
  width: 3rem;
  height: 3rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.12);
}

.ncenter__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, rgba(52, 211, 153, 0.16) var(--gk), rgb(37 99 235 / 0.16));
  color: color-mix(in oklab, #6ee7b7 var(--gk), var(--gt));
  font-weight: 800;
  text-transform: uppercase;
}

.ncenter__unread {
  position: absolute;
  top: 0.85rem;
  right: 0.9rem;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 999px;
  background: #3b82f6;
  box-shadow:
    0 0 0 3px rgba(59, 130, 246, 0.22),
    0 0 0 2px var(--panel-card, #0c1220);
  pointer-events: none;
}

.ncenter__live-game {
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

.ncenter__live-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6);
  animation: ncenter-live-pulse 1.6s ease-out infinite;
}

@keyframes ncenter-live-pulse {
  0% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.6); }
  70% { box-shadow: 0 0 0 6px rgba(239, 68, 68, 0); }
  100% { box-shadow: 0 0 0 0 rgba(239, 68, 68, 0); }
}

.ncenter__row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.45rem 0.85rem;
}

.ncenter__row p {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.45;
  color: var(--panel-text, #e8eef7);
}

.ncenter__row em {
  font-style: normal;
  color: var(--panel-muted, #64748b);
}

.ncenter__row time {
  color: var(--panel-muted, #64748b);
  font-size: 0.75rem;
  font-weight: 650;
  white-space: nowrap;
}

.ncenter__actions {
  margin-top: 0.5rem;
}

.ncenter__row time {
  position: relative;
  z-index: 2;
  text-shadow: 0 1px 4px rgb(0 0 0 / calc(0.8 * var(--sh)));
}

.ncenter__item[data-type="friend_live"] .ncenter__row time {
  color: rgb(var(--ink) / calc(0.85 + var(--ia)));
}

.ncenter__item[data-type="friend_live"] .ncenter__ibtn {
  color: rgb(var(--ink) / calc(0.85 + var(--ia)));
  background: rgb(var(--shade) / calc(0.45 * var(--sh)));
}

.ncenter__item {
  cursor: pointer;
}
</style>
