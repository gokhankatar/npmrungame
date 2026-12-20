<script setup lang="ts">
import { addDoc, getDocs, limit, query, serverTimestamp } from "firebase/firestore";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useFriendInbox } from "~/composables/social/useFriendInbox";
import { resolveGameCardImage } from "~/composables/data/handleData";
import { gamesCollection } from "~/utils/games/channelOwnerGames";
import { extractSteamAppId, namesLikelyMatch, normalizeGameName } from "~/utils/platforms/steamMatch";
import { logPanelActivity } from "~/utils/panel/panelActivity";
import store from "~/store/store";
import { useSuggestionDismissals } from "~/composables/panel/useSuggestionDismissals";

type FriendGame = {
  key: string;
  friendUid: string;
  friendName: string;
  friendPhoto: string | null;
  game: Record<string, any>;
};

type FriendGroup = {
  friendUid: string;
  friendName: string;
  friendPhoto: string | null;
  games: FriendGame[];
};

const props = defineProps<{
  radarGames: any[];
}>();

const emit = defineEmits<{
  added: [];
}>();

const { $firestore } = useNuxtApp();
const { tx } = useAppLocale();
const _store = store();
const { friends, loading: friendsLoading, refresh: refreshFriends } =
  useFriendInbox();

const dismissals = useSuggestionDismissals();

const loading = ref(false);
const hasLoaded = ref(false);
const errorMsg = ref("");
const suggestions = ref<FriendGame[]>([]);
const dismissed = ref<Set<string>>(new Set());
const panelHidden = ref(false);
const addingKey = ref<string | null>(null);
const addingAll = ref(false);

const uid = computed(() => String(_store.user?.uid || "").trim());

function dismissStoreKey(id: string) {
  return `friend_radar_suggest_dismissed_${id}`;
}
function panelHiddenKey(id: string) {
  return `friend_radar_suggest_hidden_${id}`;
}

function loadDismissed(id: string) {
  try {
    const raw = localStorage.getItem(dismissStoreKey(id));
    const arr = raw ? (JSON.parse(raw) as string[]) : [];
    dismissed.value = new Set((arr || []).map(String).filter(Boolean));
  } catch {
    dismissed.value = new Set();
  }
}

function saveDismissed(id: string) {
  localStorage.setItem(
    dismissStoreKey(id),
    JSON.stringify([...dismissed.value])
  );
}

/** Başka cihaz / PWA’da kaldırılanları hesaptan al, yerelleri hesaba yaz */
async function syncDismissed(id: string) {
  const merged = await dismissals.merge("friend", dismissed.value);
  dismissed.value = new Set(merged);
  saveDismissed(id);
}

function loadPanelHidden(id: string) {
  try {
    panelHidden.value = localStorage.getItem(panelHiddenKey(id)) === "1";
  } catch {
    panelHidden.value = false;
  }
}

function savePanelHidden(id: string) {
  localStorage.setItem(panelHiddenKey(id), panelHidden.value ? "1" : "0");
}

function gameMatchKey(g: Record<string, any>) {
  const steam = extractSteamAppId(g);
  if (steam) return `steam_${steam}`;
  const rawg = Number(g.id || g.rawgId || 0);
  if (rawg > 0) return `rawg_${rawg}`;
  const psn = String(g.psnProductId || g.productId || "").trim();
  if (psn) return `psn_${psn}`;
  return `name_${normalizeGameName(String(g.name || ""))}`;
}

function matchesMine(g: Record<string, any>) {
  const key = gameMatchKey(g);
  const name = String(g.name || "");
  return props.radarGames.some((mine) => {
    if (gameMatchKey(mine) === key) return true;
    return name && mine?.name && namesLikelyMatch(String(mine.name), name);
  });
}

function cover(g: Record<string, any>) {
  return resolveGameCardImage(g) || g?.background_image || g?.cover_image || "";
}

const visible = computed(() =>
  suggestions.value.filter(
    (s) => !dismissed.value.has(s.key) && !matchesMine(s.game)
  )
);

const groups = computed((): FriendGroup[] => {
  const map = new Map<string, FriendGroup>();
  for (const s of visible.value) {
    let g = map.get(s.friendUid);
    if (!g) {
      g = {
        friendUid: s.friendUid,
        friendName: s.friendName,
        friendPhoto: s.friendPhoto,
        games: [],
      };
      map.set(s.friendUid, g);
    }
    g.games.push(s);
  }
  return [...map.values()];
});

const suggestCount = computed(() => visible.value.length);
const showReveal = computed(
  () => panelHidden.value && suggestCount.value > 0
);
const showShell = computed(
  () =>
    !!uid.value &&
    (friendsLoading.value ||
      loading.value ||
      suggestCount.value > 0 ||
      showReveal.value ||
      (!!errorMsg.value && hasLoaded.value))
);

function toPayload(g: Record<string, any>, friendUid: string) {
  const { firestoreId: _id, ...rest } = g;
  return {
    ...rest,
    source: "friend_radar_suggest",
    suggestedByUid: friendUid,
    createdAt: serverTimestamp(),
  };
}

async function persistOne(item: FriendGame) {
  if (!uid.value || !$firestore) return false;
  if (matchesMine(item.game) || dismissed.value.has(item.key)) {
    removeSuggestion(item.key);
    return true;
  }
  await addDoc(
    gamesCollection($firestore, uid.value, "upcoming_games"),
    toPayload(item.game, item.friendUid)
  );
  await logPanelActivity($firestore, uid.value, {
    type: "radar_add",
    title: "Radara eklendi",
    gameName: item.game.name,
    cover: resolveGameCardImage(item.game) || null,
    isPublic: Boolean(_store.user?.activityPublic),
  });
  removeSuggestion(item.key);
  return true;
}

async function addOne(item: FriendGame) {
  if (addingKey.value || addingAll.value) return;
  addingKey.value = item.key;
  errorMsg.value = "";
  try {
    await persistOne(item);
    emit("added");
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.friendRadar.addFail");
  } finally {
    addingKey.value = null;
  }
}

async function addGroup(group: FriendGroup) {
  if (addingAll.value || addingKey.value || !group.games.length) return;
  addingAll.value = true;
  errorMsg.value = "";
  let any = false;
  try {
    for (const item of [...group.games]) {
      try {
        const ok = await persistOne(item);
        if (ok) any = true;
      } catch (e: any) {
        errorMsg.value = e?.message || tx("panel.friendRadar.addFail");
        break;
      }
    }
    if (any) emit("added");
  } finally {
    addingAll.value = false;
  }
}

function removeSuggestion(key: string) {
  dismissed.value.add(key);
  suggestions.value = suggestions.value.filter((s) => s.key !== key);
  if (uid.value) saveDismissed(uid.value);
  void dismissals.push("friend", [key]);
}

function hidePanel() {
  panelHidden.value = true;
  if (uid.value) savePanelHidden(uid.value);
}

function showPanel() {
  panelHidden.value = false;
  if (uid.value) savePanelHidden(uid.value);
  void loadSuggestions();
}

async function loadFriendRadar(friendUid: string) {
  if (!$firestore) return [] as Record<string, any>[];
  try {
    const snap = await getDocs(
      query(gamesCollection($firestore, friendUid, "upcoming_games"), limit(24))
    );
    return snap.docs.map((d) => ({
      firestoreId: d.id,
      ...d.data(),
    }));
  } catch {
    return [];
  }
}

async function loadSuggestions() {
  if (!uid.value || !$firestore || loading.value) return;
  loading.value = true;
  errorMsg.value = "";
  loadDismissed(uid.value);
  loadPanelHidden(uid.value);

  try {
    await syncDismissed(uid.value);
    await refreshFriends();
    const friendList = friends.value.slice(0, 8);
    if (!friendList.length) {
      suggestions.value = [];
      return;
    }

    const mineKeys = new Set(props.radarGames.map((g) => gameMatchKey(g)));
    const seenGameKeys = new Set<string>();
    const out: FriendGame[] = [];

    for (const f of friendList) {
      if (out.length >= 12) break;
      const games = await loadFriendRadar(f.otherUid);
      let taken = 0;
      for (const g of games) {
        if (taken >= 4 || out.length >= 12) break;
        const name = String(g.name || "").trim();
        if (!name) continue;
        const gKey = gameMatchKey(g);
        if (!gKey || gKey === "name_") continue;
        if (mineKeys.has(gKey) || matchesMine(g)) continue;
        if (seenGameKeys.has(gKey)) continue;
        if (dismissed.value.has(`${f.otherUid}:${gKey}`)) continue;

        seenGameKeys.add(gKey);
        const key = `${f.otherUid}:${gKey}`;
        out.push({
          key,
          friendUid: f.otherUid,
          friendName: f.otherName || "Oyuncu",
          friendPhoto: f.otherPhoto,
          game: g,
        });
        taken += 1;
      }
    }

    suggestions.value = out;
  } catch (e: any) {
    errorMsg.value = e?.message || tx("panel.friendRadar.loadFail");
    suggestions.value = [];
  } finally {
    loading.value = false;
    hasLoaded.value = true;
  }
}

watch(
  () => [uid.value, friends.value.length, props.radarGames.length] as const,
  () => {
    if (!uid.value) return;
    loadDismissed(uid.value);
    loadPanelHidden(uid.value);
    void loadSuggestions();
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="showShell" class="frs-wrap">
    <button
      v-if="showReveal"
      type="button"
      class="frs-reveal"
      @click="showPanel"
    >
      <v-icon icon="mdi-account-group-outline" size="18" />
      <span>
        {{ tx("panel.friendRadar.showAgain") }}
        <em>({{ suggestCount }})</em>
      </span>
      <v-icon icon="mdi-eye-outline" size="18" />
    </button>

    <section v-else class="frs">
      <header class="frs__head">
        <div class="frs__title">
          <v-icon icon="mdi-account-heart-outline" size="22" />
          <div>
            <strong>{{ tx("panel.friendRadar.title") }}</strong>
            <p>{{ tx("panel.friendRadar.subtitle") }}</p>
          </div>
        </div>
        <div class="frs__actions">
          <button
            type="button"
            class="frs__btn frs__btn--ghost"
            :disabled="addingAll || !!addingKey"
            @click="hidePanel"
          >
            <v-icon icon="mdi-eye-off-outline" size="16" />
            {{ tx("panel.friendRadar.hide") }}
          </button>
          <button
            type="button"
            class="frs__btn frs__btn--ghost"
            :disabled="loading || friendsLoading"
            @click="loadSuggestions"
          >
            <v-icon icon="mdi-refresh" size="18" />
          </button>
        </div>
      </header>

      <p v-if="errorMsg" class="frs__err">{{ errorMsg }}</p>

      <div v-if="(loading || friendsLoading) && !visible.length" class="frs__loading">
        <v-progress-circular indeterminate size="22" width="2" color="#a78bfa" />
        <span>{{ tx("panel.friendRadar.loading") }}</span>
      </div>

      <div v-else-if="groups.length" class="frs__groups">
        <article
          v-for="group in groups"
          :key="group.friendUid"
          class="frs__group"
        >
          <header class="frs__group-head">
            <div class="frs__who">
              <img
                v-if="group.friendPhoto"
                :src="group.friendPhoto"
                :alt="group.friendName"
                class="frs__avatar"
              />
              <span v-else class="frs__avatar frs__avatar--ph">
                {{ group.friendName.charAt(0).toUpperCase() }}
              </span>
              <div>
                <strong>{{
                  tx("panel.friendRadar.friendTitle").replace(
                    "{name}",
                    group.friendName
                  )
                }}</strong>
                <p>{{ tx("panel.friendRadar.friendLead") }}</p>
              </div>
            </div>
            <button
              v-if="group.games.length > 1"
              type="button"
              class="frs__btn frs__btn--primary"
              :disabled="addingAll || !!addingKey"
              @click="addGroup(group)"
            >
              {{
                addingAll
                  ? tx("panel.friendRadar.adding")
                  : tx("panel.friendRadar.addAll")
              }}
            </button>
          </header>

          <ul class="frs__list">
            <li
              v-for="item in group.games"
              :key="item.key"
              class="frs__item"
            >
              <div class="frs__cover-wrap" aria-hidden="true">
                <img
                  v-if="cover(item.game)"
                  :src="cover(item.game)"
                  :alt="item.game.name"
                  class="frs__cover"
                  loading="lazy"
                />
                <span v-else class="frs__cover-ph">
                  <v-icon icon="mdi-gamepad-variant-outline" size="22" />
                </span>
              </div>
              <div class="frs__meta">
                <strong>{{ item.game.name }}</strong>
                <span>{{
                  tx("panel.friendRadar.fromFriend").replace(
                    "{name}",
                    item.friendName
                  )
                }}</span>
              </div>
              <div class="frs__item-actions">
                <button
                  type="button"
                  class="frs__btn frs__btn--primary"
                  :disabled="addingAll || addingKey === item.key"
                  @click="addOne(item)"
                >
                  {{
                    addingKey === item.key
                      ? tx("panel.friendRadar.adding")
                      : tx("panel.friendRadar.addOne")
                  }}
                </button>
                <button
                  type="button"
                  class="frs__btn frs__btn--danger"
                  :disabled="addingAll || addingKey === item.key"
                  @click="removeSuggestion(item.key)"
                >
                  {{ tx("panel.friendRadar.remove") }}
                </button>
              </div>
            </li>
          </ul>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.frs-wrap {
  margin: 0 0 1.1rem;
}

.frs-reveal {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 999px;
  border: 1px solid rgba(167, 139, 250, 0.35);
  background: rgba(167, 139, 250, 0.1);
  color: color-mix(in oklab, #ddd6fe var(--ck), #635494);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 750;
  cursor: pointer;
}

.frs-reveal em {
  font-style: normal;
  font-weight: 850;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  margin-left: 0.15rem;
}

.frs {
  padding: 0.95rem 1rem 1.05rem;
  border-radius: 1rem;
  border: 1px solid rgba(167, 139, 250, 0.28);
  background:
    radial-gradient(
      ellipse 80% 90% at 0% 0%,
      rgba(167, 139, 250, 0.14),
      transparent 55%
    ),
    color-mix(in srgb, rgba(14, 12, 28, 0.78) var(--dk), rgb(255 255 255 / 0.78));
}

.frs__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.frs__title {
  display: flex;
  gap: 0.7rem;
  align-items: flex-start;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}

.frs__title strong {
  display: block;
  color: color-mix(in oklab, #f5f3ff var(--tn), #0f172a);
  font-size: 1rem;
  font-weight: 850;
  letter-spacing: -0.02em;
}

.frs__title p {
  margin: 0.25rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.82rem;
  line-height: 1.45;
  max-width: 36rem;
}

.frs__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.frs__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
  min-height: 2.1rem;
  padding: 0.35rem 0.8rem;
  border-radius: 0.75rem;
  border: 1px solid transparent;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
  white-space: nowrap;
}

.frs__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.frs__btn--primary {
  background: rgba(167, 139, 250, 0.18);
  border-color: rgba(167, 139, 250, 0.42);
  color: color-mix(in oklab, #ddd6fe var(--ck), #635494);
}

.frs__btn--ghost {
  background: rgb(var(--ink) / 0.04);
  border-color: rgb(var(--ink) / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.frs__btn--danger {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(248, 113, 113, 0.35);
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
}

.frs__err {
  margin: 0.65rem 0 0;
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  font-size: 0.82rem;
}

.frs__loading {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0.9rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.85rem;
}

.frs__groups {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  margin-top: 0.95rem;
}

.frs__group {
  padding: 0.75rem 0.8rem 0.85rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.frs__group-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  margin-bottom: 0.7rem;
}

.frs__who {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
}

.frs__avatar {
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgba(167, 139, 250, 0.35);
  flex-shrink: 0;
}

.frs__avatar--ph {
  display: grid;
  place-items: center;
  background: rgba(167, 139, 250, 0.16);
  color: color-mix(in oklab, #ddd6fe var(--ck), #635494);
  font-weight: 850;
  font-size: 0.95rem;
}

.frs__who strong {
  display: block;
  color: color-mix(in oklab, #f5f3ff var(--tn), #0f172a);
  font-size: 0.92rem;
  font-weight: 850;
  line-height: 1.25;
}

.frs__who p {
  margin: 0.15rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.75rem;
  line-height: 1.35;
}

.frs__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.frs__item {
  display: grid;
  grid-template-columns: 4.5rem minmax(0, 1fr) auto;
  gap: 0.7rem;
  align-items: center;
  padding: 0.45rem;
  border-radius: 0.75rem;
  background: rgb(var(--shade) / calc(0.18 * var(--sh)));
}

@media (max-width: 720px) {
  .frs__item {
    grid-template-columns: 3.75rem minmax(0, 1fr);
  }

  .frs__item-actions {
    grid-column: 1 / -1;
    justify-content: stretch;
  }

  .frs__item-actions .frs__btn {
    flex: 1;
  }
}

.frs__cover-wrap {
  width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: 0.55rem;
  overflow: hidden;
  background: rgb(var(--shade) / calc(0.35 * var(--sh)));
}

.frs__cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.frs__cover-ph {
  width: 100%;
  height: 100%;
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.frs__meta strong {
  display: block;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
  font-size: 0.9rem;
  font-weight: 800;
  line-height: 1.25;
}

.frs__meta span {
  display: block;
  margin-top: 0.2rem;
  color: color-mix(in oklab, #a78bfa var(--ck), #6845b5);
  font-size: 0.72rem;
  font-weight: 700;
}

.frs__item-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  justify-content: flex-end;
}
</style>
