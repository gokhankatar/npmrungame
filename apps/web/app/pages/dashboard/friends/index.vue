<script setup lang="ts">
import { collection, getDocs, type Firestore } from "firebase/firestore";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useAuthReady } from "~/composables/auth/useAuthReady";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import {
  friendProfileLabel,
  friendProfilePhoto,
} from "~/utils/social/friendSocial";
import { FRIEND_PLATFORMS, type FriendStatus } from "~/utils/social/friendStatus";
import { formatNotifTime } from "~/utils/social/notifTime";
import store from "~/store/store";

/* ---- arkadaşların durumu: oyunda / çevrimiçi / en son ne zaman ---- */
const { status, nowMs, loadStatus } = useFriendStatus();
const RANK = { playing: 0, online: 1, away: 2 } as const;
const rankOf = (uid: string) => (status.value[uid] ? RANK[status.value[uid]!.state] : 3);
/** Oyunda olanlar, sonra çevrimiçiler, sonra en son görülenler */
const friendCards = computed(() =>
  friends.value
    .map((f) => ({ ...f, s: status.value[f.otherUid] || null }))
    .sort((a, b) => rankOf(a.otherUid) - rankOf(b.otherUid) || (b.s?.seenMs || 0) - (a.s?.seenMs || 0))
);
const isEn = computed(() => locale.value === "en");
function statusText(s: FriendStatus) {
  if (s.state === "online") return isEn.value ? "Online" : "Çevrimiçi";
  if (s.state === "away") {
    const ago = formatNotifTime(s.seenMs || 0, isEn.value ? "en" : "tr", nowMs.value);
    return isEn.value ? `Last online: ${ago}` : `${ago.charAt(0).toLocaleUpperCase("tr")}${ago.slice(1)} çevrimiçiydi`;
  }
  const min = s.sinceMs ? Math.floor((nowMs.value - s.sinceMs) / 60_000) : 0;
  if (min < 1) return isEn.value ? "In game now" : "Şu an oyunda";
  const t = min < 60 ? `${min} ${isEn.value ? "min" : "dakika"}` : `${Math.floor(min / 60)} ${isEn.value ? "h" : "saat"}`;
  return isEn.value ? `Playing for ${t}` : `${t}${min < 60 ? "dır" : "tir"} oyunda`;
}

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

const { tx, locale } = useAppLocale();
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
const showSearch = ref(false);
const searchInputEl = ref<HTMLInputElement | null>(null);
const catalog = ref<
  { uid: string; name: string; username: string; photo: string | null; hay: string }[]
>([]);
const catalogLoaded = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | null = null;

function toggleSearch() {
  showSearch.value = !showSearch.value;
  if (!showSearch.value) {
    searchQ.value = "";
    searchHits.value = [];
    searchError.value = "";
    return;
  }
  nextTick(() => searchInputEl.value?.focus());
}

/** Ortak “yüzlerce saat” oyunu → arkadaş önerisi banner’ı */
type PlaySuggest = {
  uid: string;
  name: string;
  photo: string | null;
  gameName: string;
  appId: number;
  hero: string;
  myHours: number;
  theirHours: number;
};
const MIN_SHARED_HOURS = 50;
/** Herkesin yüzlerce saati var — öneride ancak başka ortak oyun yoksa */
const COMMON_SUGGEST_APP_IDS = new Set<number>([
  730, // Counter-Strike 2
  570, // Dota 2
  440, // Team Fortress 2
  578080, // PUBG
]);
const suggest = ref<PlaySuggest | null>(null);
const suggestBusy = ref(false);
const suggestDismissed = ref(false);

function suggestDismissKey(s: PlaySuggest) {
  const me = String(_store.user?.uid || "").trim();
  return `npmrun:friendSuggest:${me}:${s.uid}:${s.appId}`;
}

function dismissSuggest() {
  if (!suggest.value) return;
  try {
    localStorage.setItem(suggestDismissKey(suggest.value), "1");
  } catch {
    /* yoksay */
  }
  suggestDismissed.value = true;
  suggest.value = null;
}

async function loadPlaySuggest() {
  const me = String(_store.user?.uid || "").trim();
  if (!me || suggestBusy.value) return;
  suggestBusy.value = true;
  try {
    type MpGame = {
      appId: number;
      name: string;
      hero: string;
      header: string;
      players: {
        uid: string;
        name: string;
        photo: string | null;
        hours: number;
      }[];
    };
    const mp = await $fetch<{ games?: MpGame[] }>("/api/most-played");
    const games = mp?.games || [];
    if (!games.length) return;

    // Benim saatlerim: Steam kütüphanem + most-played satırları (üst sınır alınır)
    const myHoursByApp = new Map<number, number>();
    const steamId = String((_store.user as any)?.steamId || "").trim();
    if (/^\d{17}$/.test(steamId)) {
      try {
        const owned = await $fetch<{
          data?: { games?: { appId: number; playtimeForeverMin: number }[] };
        }>("/api/steam/owned-games", { query: { steamId } });
        for (const g of owned?.data?.games || []) {
          const h = Math.round(Number(g.playtimeForeverMin || 0) / 60);
          if (h >= MIN_SHARED_HOURS) myHoursByApp.set(g.appId, h);
        }
      } catch {
        /* Steam gizli / hata */
      }
    }
    for (const g of games) {
      const meRow = g.players.find((p) => p.uid === me);
      if (!meRow || meRow.hours < MIN_SHARED_HOURS) continue;
      const prev = myHoursByApp.get(g.appId) || 0;
      if (meRow.hours > prev) myHoursByApp.set(g.appId, meRow.hours);
    }
    if (!myHoursByApp.size) return;

    const blocked = new Set<string>();
    for (const r of socialRows.value) {
      if (
        r.direction === "friends" ||
        r.direction === "out" ||
        r.direction === "in"
      ) {
        blocked.add(r.otherUid);
      }
    }
    blocked.add(me);

    let bestNiche: PlaySuggest | null = null;
    let bestNicheScore = 0;
    let bestCommon: PlaySuggest | null = null;
    let bestCommonScore = 0;
    for (const g of games) {
      const myH = myHoursByApp.get(g.appId);
      if (!myH) continue;
      const isCommon = COMMON_SUGGEST_APP_IDS.has(g.appId);
      for (const p of g.players) {
        if (blocked.has(p.uid) || p.hours < MIN_SHARED_HOURS) continue;
        try {
          if (
            localStorage.getItem(
              `npmrun:friendSuggest:${me}:${p.uid}:${g.appId}`
            )
          )
            continue;
        } catch {
          /* yoksay */
        }
        const score = Math.min(myH, p.hours) * 2 + Math.max(myH, p.hours);
        const row: PlaySuggest = {
          uid: p.uid,
          name: p.name,
          photo: p.photo,
          gameName: g.name,
          appId: g.appId,
          hero: g.hero || g.header,
          myHours: myH,
          theirHours: p.hours,
        };
        if (isCommon) {
          if (score > bestCommonScore) {
            bestCommonScore = score;
            bestCommon = row;
          }
        } else if (score > bestNicheScore) {
          bestNicheScore = score;
          bestNiche = row;
        }
      }
    }
    // CS2 vb. herkes oynuyor → önce Arc Raiders gibi “niş” ortak manyaklık
    suggest.value = bestNiche || bestCommon;
  } catch {
    suggest.value = null;
  } finally {
    suggestBusy.value = false;
  }
}

async function onSuggestAdd() {
  if (!suggest.value) return;
  const uid = suggest.value.uid;
  await sendFriendRequest(uid);
  dismissSuggest();
}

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
    const hay = norm(
      [name, username, data.firstName, data.lastName, data.displayName]
        .filter(Boolean)
        .join(" ")
    );
    rows.push({
      uid,
      name,
      username: username,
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
  // Öneri artık arkadaş / bekleyen olduysa kapat, başka aday ara
  if (
    suggest.value &&
    socialRows.value.some(
      (r) =>
        r.otherUid === suggest.value!.uid &&
        (r.direction === "friends" ||
          r.direction === "out" ||
          r.direction === "in")
    )
  ) {
    suggest.value = null;
    void loadPlaySuggest();
  }
});

async function onAdd(uid: string) {
  await sendFriendRequest(uid);
}

onMounted(async () => {
  await refresh();
  void loadPlaySuggest();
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
          @click="refresh(), loadStatus()"
        >
          <v-icon icon="mdi-refresh" size="16" />
          {{ tx("panel.notify.refresh") }}
        </button>
        <button
          type="button"
          class="friends__btn friends__btn--ok"
          :aria-expanded="showSearch"
          aria-controls="friends-search-panel"
          @click="toggleSearch"
        >
          <v-icon
            :icon="showSearch ? 'mdi-close' : 'mdi-account-plus-outline'"
            size="16"
          />
          {{
            showSearch
              ? tx("panel.friends.searchClose")
              : tx("panel.friends.add")
          }}
        </button>
      </div>
    </header>

    <p v-if="pollError" class="friends__err">{{ pollError }}</p>

    <section
      v-if="showSearch"
      id="friends-search-panel"
      class="friends__search"
      aria-labelledby="friends-search-title"
    >
      <h2 id="friends-search-title" class="friends__h2">
        {{ tx("panel.friends.searchTitle") }}
      </h2>
      <p class="friends__search-lead">{{ tx("panel.friends.searchLead") }}</p>
      <label class="friends__search-box">
        <v-icon icon="mdi-magnify" size="18" class="friends__search-ico" />
        <input
          ref="searchInputEl"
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

    <!-- Ortak çok oynanan oyun → arkadaş önerisi -->
    <aside
      v-if="suggest && !suggestDismissed"
      class="friends__suggest k-dark"
      :style="{ '--sg-bg': `url(${suggest.hero})` }"
      :aria-label="tt('Arkadaş önerisi')"
    >
      <div class="friends__suggest-veil" aria-hidden="true" />
      <button
        type="button"
        class="friends__suggest-x"
        :aria-label="tx('panel.friends.suggestDismiss')"
        @click="dismissSuggest"
      >
        <v-icon icon="mdi-close" size="18" />
      </button>
      <div class="friends__suggest-body">
        <div class="friends__suggest-people">
          <img
            v-if="suggest.photo"
            :src="suggest.photo"
            alt=""
            class="friends__av friends__av--lg"
          />
          <span v-else class="friends__av friends__av--lg friends__av--fb">{{
            suggest.name.slice(0, 1)
          }}</span>
        </div>
        <div class="friends__suggest-copy">
          <p class="friends__suggest-eyebrow">
            <v-icon icon="mdi-fire" size="15" />
            {{ tx("panel.friends.suggestEyebrow") }}
          </p>
          <h2 class="friends__suggest-title">
            {{
              tx("panel.friends.suggestTitle")
                .replace("{name}", suggest.name)
                .replace("{game}", suggest.gameName)
            }}
          </h2>
          <p class="friends__suggest-lead">
            {{ tx("panel.friends.suggestLead") }}
          </p>
          <div class="friends__suggest-hours">
            <span
              >{{ tx("panel.friends.suggestYou") }}
              <b
                >{{ suggest.myHours.toLocaleString() }}
                {{ tx("panel.friends.suggestHoursUnit") }}</b
              ></span
            >
            <span
              >{{ suggest.name }}
              <b
                >{{ suggest.theirHours.toLocaleString() }}
                {{ tx("panel.friends.suggestHoursUnit") }}</b
              ></span
            >
          </div>
          <div class="friends__suggest-actions">
            <button
              type="button"
              class="friends__btn friends__btn--ok"
              :disabled="busyUid === suggest.uid"
              @click="onSuggestAdd"
            >
              <v-icon icon="mdi-account-plus-outline" size="16" />
              {{ tx("panel.friends.add") }}
            </button>
            <NuxtLink
              :to="`/oyuncu/${suggest.uid}`"
              class="friends__btn friends__btn--ghost"
            >
              {{ tx("panel.friends.suggestProfile") }}
            </NuxtLink>
          </div>
        </div>
      </div>
    </aside>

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
        <li v-for="f in friendCards" :key="f.otherUid" class="friends__card" :data-state="f.s?.state">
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
            <span v-if="f.s" class="friends__status">
              <span class="friends__state"><i v-if="f.s.state !== 'away'" aria-hidden="true" />{{ statusText(f.s) }}</span>
              <span v-if="f.s.state === 'playing'" class="friends__game" :title="f.s.game">
                <v-icon :icon="FRIEND_PLATFORMS[f.s.platform!].icon" size="15" /><span>{{ f.s.game }}</span>
              </span>
            </span>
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
              {{ tt("Profil") }}
            </NuxtLink>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.friends {
  max-width: max(56rem * var(--wide-k, 1), var(--wide-min, 0px));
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
  color: color-mix(in oklab, #fca5a5 var(--ck), #984044);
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

.friends__card[data-state="online"] {
  border-color: #22c55e;
}
.friends__card[data-state="playing"] {
  border-color: #ef4444;
  background: linear-gradient(rgb(239 68 68 / 0.14), transparent 60%), var(--panel-card, #0c1220);
  animation: friends-border 1.8s ease-in-out infinite;
}
@keyframes friends-border {
  0%, 100% { border-color: #ef4444; box-shadow: 0 0 0 1px #ef4444, 0 0 1.1rem rgb(239 68 68 / 0.4); }
  50% { border-color: rgb(239 68 68 / 0.25); box-shadow: 0 0 0 1px transparent, 0 0 1.1rem transparent; }
}
.friends__status {
  display: grid;
  justify-items: center;
  gap: 0.25rem;
  max-width: 100%;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.8rem;
  font-weight: 600;
}
.friends__state {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}
.friends__state i {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: #22c55e;
}
.friends__card[data-state="playing"] .friends__state i {
  background: #ef4444;
  animation: friends-live 1.8s ease-out infinite;
}
@keyframes friends-live {
  from { box-shadow: 0 0 0 0 rgb(239 68 68 / 0.6); }
  to { box-shadow: 0 0 0 0.5rem rgb(239 68 68 / 0); }
}
@media (prefers-reduced-motion: reduce) {
  .friends__card[data-state="playing"],
  .friends__card[data-state="playing"] .friends__state i { animation: none; }
}
.friends__game {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  max-width: 100%;
  color: var(--panel-text, #e8eef7);
  font-size: 0.86rem;
  font-weight: 750;
}
.friends__game span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.friends__card-actions {
  margin-top: auto;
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

.friends__suggest {
  position: relative;
  isolation: isolate;
  margin-top: 1.35rem;
  min-height: 11.5rem;
  overflow: hidden;
  border-radius: 1.15rem;
  border: 1px solid
    color-mix(in srgb, var(--panel-accent, #69f0ae) 28%, transparent);
  background:
    linear-gradient(
      105deg,
      rgb(6 10 18 / 0.92) 0%,
      rgb(6 10 18 / 0.72) 48%,
      rgb(6 10 18 / 0.45) 100%
    ),
    var(--sg-bg) center / cover no-repeat;
  box-shadow: 0 12px 40px rgb(0 0 0 / calc(0.28 * var(--sh)));
}

.friends__suggest-veil {
  position: absolute;
  inset: 0;
  z-index: 0;
  background:
    radial-gradient(
      70% 90% at 100% 50%,
      color-mix(in srgb, var(--panel-accent, #69f0ae) 18%, transparent),
      transparent 60%
    );
  pointer-events: none;
}

.friends__suggest-x {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border: 0;
  border-radius: 999px;
  background: rgb(var(--shade) / calc(0.45 * var(--sh)));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  cursor: pointer;
}

.friends__suggest-x:hover {
  background: rgb(0 0 0 / 0.65);
}

.friends__suggest-body {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem 1.15rem;
  padding: 1.15rem 1.2rem 1.25rem;
  padding-right: 2.6rem;
}

.friends__suggest-people {
  flex-shrink: 0;
}

.friends__suggest-copy {
  flex: 1 1 16rem;
  min-width: 0;
}

.friends__suggest-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0 0 0.35rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-accent, #69f0ae);
}

.friends__suggest-title {
  margin: 0;
  font-size: clamp(1.05rem, 2.4vw, 1.35rem);
  font-weight: 900;
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: color-mix(in oklab, #f4f7fb var(--tn), #0f172a);
  text-wrap: balance;
}

.friends__suggest-lead {
  margin: 0.4rem 0 0;
  font-size: 0.92rem;
  font-weight: 650;
  color: color-mix(in oklab, rgb(226 232 240 / 0.88) var(--tn), rgb(11 18 32 / 1));
}

.friends__suggest-hours {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
  margin-top: 0.65rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: color-mix(in oklab, rgb(203 213 225 / 0.92) var(--tn), rgb(11 18 32 / 1));
}

.friends__suggest-hours b {
  color: var(--panel-accent, #69f0ae);
  font-weight: 850;
}

.friends__suggest-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.85rem;
}

.friends__suggest .friends__btn--ghost {
  background: rgb(var(--ink) / 0.08);
  border-color: rgb(var(--ink) / 0.22);
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
}

@media (max-width: 560px) {
  .friends__suggest-body {
    padding: 1rem 1rem 1.1rem;
    padding-right: 2.4rem;
  }
}
</style>
