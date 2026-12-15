<script setup lang="ts">
import { collection, getDocs, type Firestore } from "firebase/firestore";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/useAppLocale";
import { useAuthReady } from "~/composables/useAuthReady";
import { useFriendInbox } from "~/composables/useFriendInbox";
import {
  friendProfileLabel,
  friendProfilePhoto,
} from "~/utils/friendSocial";
import store from "~/store/store";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

type SearchHit = {
  uid: string;
  name: string;
  username: string;
  photo: string | null;
  status: "none" | "friends" | "out" | "in";
};

const { tx } = useAppLocale();
const { $firestore } = useNuxtApp();
const { waitForAuth } = useAuthReady();
const _store = store();
const {
  friends,
  incomingRequests,
  outgoingRequests,
  socialRows,
  loading,
  busyUid,
  pollError,
  refresh,
  acceptFriend,
  declineFriend,
  sendFriendRequest,
} = useFriendInbox();

useSeoMeta({
  title: () => `${tx("panel.friends.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const searchQ = ref("");
const searchBusy = ref(false);
const searchError = ref("");
const searchHits = ref<SearchHit[]>([]);
const catalog = ref<
  { uid: string; name: string; username: string; photo: string | null; hay: string }[]
>([]);
const catalogLoaded = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | null = null;

function norm(s: string) {
  return s
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim();
}

function statusFor(uid: string): SearchHit["status"] {
  const row = socialRows.value.find((r) => r.otherUid === uid);
  if (!row) return "none";
  if (row.direction === "friends") return "friends";
  if (row.direction === "out") return "out";
  if (row.direction === "in") return "in";
  return "none";
}

async function ensureCatalog() {
  if (catalogLoaded.value) return;
  const firestore = $firestore as Firestore | undefined;
  if (!firestore) return;
  const me =
    String(_store.user?.uid || "").trim() || (await waitForAuth()) || "";
  const snap = await getDocs(collection(firestore, "registered_users"));
  const rows: typeof catalog.value = [];
  for (const d of snap.docs) {
    const data = d.data() as Record<string, any>;
    const uid = String(data.uid || d.id).trim();
    if (!uid || (me && uid === me)) continue;
    const username = String(data.username || "").trim();
    const name = friendProfileLabel(data, username || "Oyuncu");
    const email = String(data.email || "").trim();
    const hay = norm(
      [name, username, data.firstName, data.lastName, data.displayName, email]
        .filter(Boolean)
        .join(" ")
    );
    rows.push({
      uid,
      name,
      username: username || email.split("@")[0] || "",
      photo: friendProfilePhoto(data),
      hay,
    });
  }
  catalog.value = rows;
  catalogLoaded.value = true;
}

function runSearch(qRaw: string) {
  const q = norm(qRaw);
  if (q.length < 2) {
    searchHits.value = [];
    searchError.value = "";
    return;
  }
  const hits = catalog.value
    .filter((r) => r.hay.includes(q))
    .slice(0, 24)
    .map((r) => ({
      uid: r.uid,
      name: r.name,
      username: r.username,
      photo: r.photo,
      status: statusFor(r.uid),
    }));
  searchHits.value = hits;
  searchError.value = hits.length
    ? ""
    : tx("panel.friends.searchEmpty");
}

async function onSearchInput() {
  searchError.value = "";
  if (searchTimer) clearTimeout(searchTimer);
  const q = searchQ.value;
  if (norm(q).length < 2) {
    searchHits.value = [];
    return;
  }
  searchTimer = setTimeout(async () => {
    searchBusy.value = true;
    try {
      await ensureCatalog();
      runSearch(q);
    } catch (e: any) {
      searchError.value = e?.message || tx("panel.friends.searchFail");
      searchHits.value = [];
    } finally {
      searchBusy.value = false;
    }
  }, 280);
}

watch(socialRows, () => {
  if (searchHits.value.length) runSearch(searchQ.value);
});

async function onAdd(uid: string) {
  await sendFriendRequest(uid);
}

onMounted(() => {
  void refresh();
});

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer);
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

    <section class="friends__search" aria-labelledby="friends-search-title">
      <h2 id="friends-search-title" class="friends__h2">
        {{ tx("panel.friends.searchTitle") }}
      </h2>
      <p class="friends__search-lead">{{ tx("panel.friends.searchLead") }}</p>
      <label class="friends__search-box">
        <v-icon icon="mdi-magnify" size="18" class="friends__search-ico" />
        <input
          v-model="searchQ"
          type="search"
          autocomplete="off"
          spellcheck="false"
          :placeholder="tx('panel.friends.searchPlaceholder')"
          @input="onSearchInput"
        />
        <v-progress-circular
          v-if="searchBusy"
          indeterminate
          size="18"
          width="2"
          color="success"
        />
      </label>
      <p v-if="searchError && norm(searchQ).length >= 2" class="friends__search-msg">
        {{ searchError }}
      </p>
      <ul v-if="searchHits.length" class="friends__list friends__list--search">
        <li
          v-for="h in searchHits"
          :key="`s-${h.uid}`"
          class="friends__item"
        >
          <img
            v-if="h.photo"
            :src="h.photo"
            alt=""
            class="friends__av"
          />
          <span v-else class="friends__av friends__av--fb">{{
            h.name.slice(0, 1)
          }}</span>
          <div class="friends__meta">
            <strong>{{ h.name }}</strong>
            <small v-if="h.username">@{{ h.username }}</small>
          </div>
          <div class="friends__actions">
            <button
              v-if="h.status === 'none'"
              type="button"
              class="friends__btn friends__btn--ok friends__btn--sm"
              :disabled="busyUid === h.uid"
              @click="onAdd(h.uid)"
            >
              <v-icon icon="mdi-account-plus-outline" size="15" />
              {{ tx("panel.friends.add") }}
            </button>
            <button
              v-else-if="h.status === 'in'"
              type="button"
              class="friends__btn friends__btn--ok friends__btn--sm"
              :disabled="busyUid === h.uid"
              @click="acceptFriend(h.uid)"
            >
              <v-icon icon="mdi-check" size="15" />
              {{ tx("panel.friends.accept") }}
            </button>
            <button
              v-else-if="h.status === 'out'"
              type="button"
              class="friends__btn friends__btn--sm"
              :disabled="busyUid === h.uid"
              @click="declineFriend(h.uid)"
            >
              {{ tx("panel.friends.cancel") }}
            </button>
            <span v-else class="friends__pill">{{
              tx("panel.friends.already")
            }}</span>
          </div>
        </li>
      </ul>
    </section>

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
          <NuxtLink :to="`/oyuncu/${f.otherUid}`" class="friends__card-link">
            <img
              v-if="f.otherPhoto"
              :src="f.otherPhoto"
              alt=""
              class="friends__av friends__av--lg"
            />
            <span
              v-else
              class="friends__av friends__av--lg friends__av--fb"
              >{{ f.otherName.slice(0, 1) }}</span
            >
            <strong>{{ f.otherName }}</strong>
          </NuxtLink>
          <div class="friends__card-actions">
            <NuxtLink
              :to="`/dashboard/messages?with=${f.otherUid}`"
              class="friends__btn friends__btn--ok friends__btn--sm"
            >
              <v-icon icon="mdi-message-text-outline" size="15" />
              {{ tx("panel.messages.write") }}
            </NuxtLink>
            <NuxtLink
              :to="`/oyuncu/${f.otherUid}`"
              class="friends__btn friends__btn--ghost friends__btn--sm"
            >
              Profil
            </NuxtLink>
          </div>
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

.friends__meta small {
  display: block;
  margin-top: 0.15rem;
  font-size: 0.75rem;
  font-weight: 650;
  color: var(--panel-muted, #94a3b8);
}

.friends__search {
  margin-top: 0.25rem;
  margin-bottom: 0.35rem;
  padding: 1rem 1.05rem 1.1rem;
  border-radius: 1.05rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background:
    radial-gradient(
      80% 70% at 0% 0%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.friends__search-lead {
  margin: 0.2rem 0 0.75rem;
  font-size: 0.84rem;
  color: var(--panel-muted, #94a3b8);
  line-height: 1.45;
}

.friends__search-box {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.65rem;
  padding: 0.35rem 0.75rem;
  border-radius: 0.8rem;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-soft, #1a2333);
}

.friends__search-ico {
  color: var(--panel-muted, #94a3b8);
  flex-shrink: 0;
}

.friends__search-box input {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.9rem;
  font-weight: 650;
}

.friends__search-box input::placeholder {
  color: var(--panel-muted, #94a3b8);
  opacity: 0.85;
}

.friends__search-msg {
  margin: 0.55rem 0 0;
  font-size: 0.82rem;
  font-weight: 650;
  color: var(--panel-muted, #94a3b8);
}

.friends__list--search {
  margin-top: 0.75rem;
}

.friends__pill {
  display: inline-flex;
  align-items: center;
  min-height: 2rem;
  padding: 0.25rem 0.65rem;
  border-radius: 999px;
  font-size: 0.74rem;
  font-weight: 750;
  color: var(--panel-accent, #69f0ae);
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent);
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

.friends__card-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem;
}

.friends__card-link {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  text-decoration: none;
  color: inherit;
  min-width: 0;
  width: 100%;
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
