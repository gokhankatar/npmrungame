<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/useAppLocale";
import { useFriendInbox } from "~/composables/useFriendInbox";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();
const {
  notifications,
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
  deleteAllNotifications,
} = useFriendInbox();

useSeoMeta({
  title: () => `${tx("panel.notify.centerTitle")} | npmrungame`,
  robots: "noindex, nofollow",
});

type Filter = "all" | "unread";
const filter = ref<Filter>("all");

const filtered = computed(() => {
  if (filter.value === "unread") {
    return notifications.value.filter((n) => !n.read);
  }
  return notifications.value;
});

function formatWhen(ms: number) {
  return new Date(ms).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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

async function onDeleteAll() {
  if (!notifications.value.length) return;
  if (!window.confirm(tx("panel.notify.deleteAllConfirm"))) return;
  await deleteAllNotifications();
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
        <button
          v-if="notifications.length"
          type="button"
          class="ncenter__btn ncenter__btn--danger"
          @click="onDeleteAll"
        >
          <v-icon icon="mdi-delete-outline" size="16" />
          {{ tx("panel.notify.deleteAll") }}
        </button>
      </div>
    </header>

    <p v-if="pollError" class="ncenter__err">{{ pollError }}</p>

    <div class="ncenter__toolbar">
      <div class="ncenter__filters" role="tablist">
        <button
          type="button"
          class="ncenter__chip"
          :class="{ 'ncenter__chip--on': filter === 'all' }"
          @click="filter = 'all'"
        >
          {{ tx("panel.notify.filterAll") }}
          <em>{{ notifications.length }}</em>
        </button>
        <button
          type="button"
          class="ncenter__chip"
          :class="{ 'ncenter__chip--on': filter === 'unread' }"
          @click="filter = 'unread'"
        >
          {{ tx("panel.notify.filterUnread") }}
          <em>{{ unreadCount }}</em>
        </button>
      </div>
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
      <h2>{{ tx("panel.notify.emptyTitle") }}</h2>
      <p>{{ tx("panel.notify.emptyLead") }}</p>
      <NuxtLink to="/kesfet" class="ncenter__empty-link">
        <v-icon icon="mdi-compass-outline" size="16" />
        Keşfet’e git
      </NuxtLink>
    </div>

    <ul v-else class="ncenter__list">
      <li
        v-for="n in filtered"
        :key="n.id"
        class="ncenter__item"
        :class="{ 'ncenter__item--unread': !n.read }"
      >
        <span
          v-if="!n.read"
          class="ncenter__unread"
          :title="tx('panel.notify.unread')"
          aria-label="Okunmadı"
        />

        <div class="ncenter__av-wrap">
          <img
            v-if="n.fromPhoto"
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
              <strong>{{ n.fromName }}</strong>
              <template v-if="n.type === 'friend_request'">
                {{ tx("panel.notify.friendRequest") }}
              </template>
              <template v-else-if="n.type === 'role_manager'">
                {{ tx("panel.notify.roleManager") }}
              </template>
              <template v-else-if="n.type === 'role_user'">
                {{ tx("panel.notify.roleUser") }}
              </template>
              <template v-else>
                {{ tx("panel.notify.friendAccepted") }}
              </template>
              <em v-if="n.isTest"> (test)</em>
            </p>
            <time>{{ formatWhen(n.createdAtMs) }}</time>
          </div>

          <div class="ncenter__actions">
            <template v-if="n.type === 'friend_request'">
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
            <button
              v-if="!n.read"
              type="button"
              class="ncenter__btn"
              @click="markRead(n.id)"
            >
              <v-icon icon="mdi-email-open-outline" size="16" />
              {{ tx("panel.notify.markOne") }}
            </button>
            <button
              type="button"
              class="ncenter__btn ncenter__btn--danger-ghost"
              @click="dismissNotification(n.id)"
            >
              <v-icon icon="mdi-delete-outline" size="16" />
              {{ tx("panel.notify.delete") }}
            </button>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ncenter {
  width: 100%;
  max-width: 64rem;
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

.ncenter__filters {
  display: inline-flex;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.ncenter__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.1rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-muted, #94a3b8);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
}

.ncenter__chip em {
  font-style: normal;
  font-variant-numeric: tabular-nums;
  opacity: 0.85;
}

.ncenter__chip--on {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 45%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 14%, transparent);
  color: var(--panel-accent, #69f0ae);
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
  color: #6ee7b7;
}

.ncenter__btn--danger {
  border-color: rgba(248, 113, 113, 0.4);
  background: rgba(248, 113, 113, 0.12);
  color: #fca5a5;
}

.ncenter__btn--danger-ghost {
  border-color: rgba(248, 113, 113, 0.28);
  color: #fca5a5;
}

.ncenter__count {
  display: inline-flex;
  min-width: 1.15rem;
  justify-content: center;
  padding: 0 0.28rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.22);
  font-size: 0.7rem;
  font-weight: 900;
}

.ncenter__err {
  margin: 0 0 0.85rem;
  color: #fca5a5;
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
  grid-template-columns: 3rem minmax(0, 1fr);
  gap: 0.85rem;
  padding: 1rem 1.05rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.ncenter__item--unread {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background:
    radial-gradient(
      120% 90% at 0% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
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
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.ncenter__av--fb {
  display: grid;
  place-items: center;
  background: rgba(52, 211, 153, 0.16);
  color: #6ee7b7;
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
  margin-top: 0.7rem;
}
</style>
