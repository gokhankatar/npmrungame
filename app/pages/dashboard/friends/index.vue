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
  friends,
  incomingRequests,
  outgoingRequests,
  loading,
  busyUid,
  pollError,
  refresh,
  acceptFriend,
  declineFriend,
} = useFriendInbox();

useSeoMeta({
  title: () => `${tx("panel.friends.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

async function onRemove(uid: string) {
  if (!window.confirm(tx("panel.friends.removeConfirm"))) return;
  await declineFriend(uid);
}

onMounted(() => {
  void refresh();
});
</script>

<template>
  <div class="friends">
    <header class="friends__head">
      <div>
        <PanelPageTitle :text="tx('panel.friends.title')" />
        <p class="friends__lead">{{ tx("panel.friends.lead") }}</p>
      </div>
      <div class="friends__head-actions">
        <button
          type="button"
          class="friends__btn friends__btn--ghost"
          :disabled="loading"
          @click="refresh"
        >
          <v-icon icon="mdi-refresh" size="16" />
          {{ tx("panel.notify.refresh") }}
        </button>
        <NuxtLink to="/kesfet" class="friends__btn friends__btn--ok">
          <v-icon icon="mdi-compass-outline" size="16" />
          {{ tx("panel.friends.toDiscover") }}
        </NuxtLink>
      </div>
    </header>

    <p v-if="pollError" class="friends__err">{{ pollError }}</p>

    <section
      v-if="incomingRequests.length"
      class="friends__section"
      aria-labelledby="friends-in"
    >
      <h2 id="friends-in" class="friends__h2">
        {{ tx("panel.friends.incoming") }}
        <em>{{ incomingRequests.length }}</em>
      </h2>
      <ul class="friends__list">
        <li
          v-for="r in incomingRequests"
          :key="`in-${r.otherUid}`"
          class="friends__item"
        >
          <img
            v-if="r.otherPhoto"
            :src="r.otherPhoto"
            alt=""
            class="friends__av"
          />
          <span v-else class="friends__av friends__av--fb">{{
            r.otherName.slice(0, 1)
          }}</span>
          <div class="friends__meta">
            <strong>{{ r.otherName }}</strong>
          </div>
          <div class="friends__actions">
            <button
              type="button"
              class="friends__btn friends__btn--ok friends__btn--sm"
              :disabled="busyUid === r.otherUid"
              @click="acceptFriend(r.otherUid)"
            >
              <v-icon icon="mdi-check" size="15" />
              {{ tx("panel.friends.accept") }}
            </button>
            <button
              type="button"
              class="friends__btn friends__btn--sm"
              :disabled="busyUid === r.otherUid"
              @click="declineFriend(r.otherUid)"
            >
              {{ tx("panel.friends.decline") }}
            </button>
          </div>
        </li>
      </ul>
    </section>

    <section
      v-if="outgoingRequests.length"
      class="friends__section"
      aria-labelledby="friends-out"
    >
      <h2 id="friends-out" class="friends__h2">
        {{ tx("panel.friends.outgoing") }}
        <em>{{ outgoingRequests.length }}</em>
      </h2>
      <ul class="friends__list">
        <li
          v-for="r in outgoingRequests"
          :key="`out-${r.otherUid}`"
          class="friends__item"
        >
          <img
            v-if="r.otherPhoto"
            :src="r.otherPhoto"
            alt=""
            class="friends__av"
          />
          <span v-else class="friends__av friends__av--fb">{{
            r.otherName.slice(0, 1)
          }}</span>
          <div class="friends__meta">
            <strong>{{ r.otherName }}</strong>
          </div>
          <button
            type="button"
            class="friends__btn friends__btn--sm"
            :disabled="busyUid === r.otherUid"
            @click="declineFriend(r.otherUid)"
          >
            {{ tx("panel.friends.cancel") }}
          </button>
        </li>
      </ul>
    </section>

    <section class="friends__section" aria-labelledby="friends-all">
      <h2 id="friends-all" class="friends__h2">
        {{ tx("panel.friends.title") }}
        <em>{{ friends.length }}</em>
      </h2>

      <div v-if="loading && !friends.length" class="friends__empty">
        <v-progress-circular
          indeterminate
          color="success"
          size="28"
          width="3"
        />
      </div>
      <div v-else-if="!friends.length" class="friends__empty">
        <div class="friends__empty-ico" aria-hidden="true">
          <v-icon icon="mdi-account-group-outline" size="40" />
        </div>
        <strong>{{ tx("panel.friends.empty") }}</strong>
        <p>{{ tx("panel.friends.emptyLead") }}</p>
        <NuxtLink to="/kesfet" class="friends__btn friends__btn--ok">
          <v-icon icon="mdi-compass-outline" size="16" />
          {{ tx("panel.friends.toDiscover") }}
        </NuxtLink>
      </div>
      <ul v-else class="friends__grid">
        <li v-for="f in friends" :key="f.otherUid" class="friends__card">
          <img
            v-if="f.otherPhoto"
            :src="f.otherPhoto"
            alt=""
            class="friends__av friends__av--lg"
          />
          <span v-else class="friends__av friends__av--lg friends__av--fb">{{
            f.otherName.slice(0, 1)
          }}</span>
          <strong>{{ f.otherName }}</strong>
          <button
            type="button"
            class="friends__btn friends__btn--ghost friends__btn--sm"
            :disabled="busyUid === f.otherUid"
            @click="onRemove(f.otherUid)"
          >
            {{ tx("panel.friends.remove") }}
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.friends {
  max-width: 56rem;
  margin: 0 auto;
  padding: 0.35rem 0.25rem 2.5rem;
}

.friends__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}

.friends__lead {
  margin: 0.4rem 0 0;
  max-width: 36rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.9rem;
  line-height: 1.5;
}

.friends__head-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.friends__err {
  color: #fca5a5;
  font-size: 0.85rem;
  font-weight: 650;
}

.friends__section {
  margin-top: 1.35rem;
}

.friends__h2 {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  margin: 0 0 0.75rem;
  font-size: 1.05rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  color: var(--panel-text, #e8eef7);
}

.friends__h2 em {
  font-style: normal;
  font-size: 0.78rem;
  font-weight: 750;
  color: var(--panel-muted, #94a3b8);
}

.friends__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.55rem;
}

.friends__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 0.95rem;
  border-radius: 0.95rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.friends__meta {
  flex: 1 1 8rem;
  min-width: 0;
}

.friends__meta strong {
  display: block;
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
}

.friends__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.friends__grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.75rem;
}

.friends__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  padding: 1rem 0.85rem;
  text-align: center;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.friends__card strong {
  font-size: 0.9rem;
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
  word-break: break-word;
}

.friends__av {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  flex-shrink: 0;
}

.friends__av--lg {
  width: 3.4rem;
  height: 3.4rem;
}

.friends__av--fb {
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
  color: var(--panel-accent, #69f0ae);
  font-weight: 850;
  text-transform: uppercase;
}

.friends__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 2.25rem;
  padding: 0.4rem 0.75rem;
  border-radius: 0.7rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  text-decoration: none;
  cursor: pointer;
}

.friends__btn--sm {
  min-height: 2rem;
  font-size: 0.76rem;
}

.friends__btn--ghost {
  background: transparent;
}

.friends__btn--ok {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.friends__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.friends__empty {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.45rem;
  padding: 2.25rem 1.25rem;
  border-radius: 1.1rem;
  border: 1px dashed var(--panel-border, rgb(15 23 42 / 0.16));
  background:
    radial-gradient(
      70% 60% at 50% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
      transparent 65%
    ),
    var(--panel-card, #0c1220);
  color: var(--panel-muted, #94a3b8);
}

.friends__empty-ico {
  display: grid;
  place-items: center;
  width: 4rem;
  height: 4rem;
  margin-bottom: 0.25rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.friends__empty strong {
  color: var(--panel-text, #e8eef7);
  font-size: 1.05rem;
  font-weight: 850;
}

.friends__empty p {
  margin: 0;
  max-width: 24rem;
  font-size: 0.88rem;
  line-height: 1.45;
}
</style>
