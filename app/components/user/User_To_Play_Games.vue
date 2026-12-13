<template>
  <v-row class="d-flex justify-center align-center mx-auto mt-5 mt-lg-10">
    <v-col cols="12" lg="10" class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center ga-3">
      <div
        class="d-flex align-center justify-start ga-2 ga-lg-5 mt-2 mt-lg-5"
      >
        <PanelPageTitle text="Bir ara oynayacaklarım" />
      </div>

      <div class="d-flex align-center flex-wrap justify-start justify-sm-end ga-2 w-100 w-sm-auto">
        <PanelListSort
          v-if="games.length || isLoading"
          v-model="sortMode"
        />
        <PanelListActions
          :games="games"
          title="Bir ara oynayacaklarım"
          file-name="bir-ara-oynayacaklarim"
          :editing="bulkDeleteMode"
          :edit-disabled="!games.length"
          @add="isAddGame = true"
          @edit="toggleBulkMode"
        />
      </div>
    </v-col>

    <v-col cols="12" lg="10">
      <p v-if="statusMsg" class="to-play-status" :class="{ 'to-play-status--err': statusErr }">
        {{ statusMsg }}
      </p>

      <div v-if="!isLoading && (steamLinked || allGamesCount > 0)" class="to-play-toolbar">
        <template v-if="steamLinked">
          <p v-if="wishlistOnlyCount > 0" class="to-play-wish-hint">
            <v-icon icon="mdi-steam" size="16" />
            {{
              tx("panel.toPlay.wishlistHint")
                .replace("{n}", String(wishlistOnlyCount))
                .replace("{total}", String(allGamesCount))
            }}
          </p>
          <p v-else class="to-play-wish-hint to-play-wish-hint--muted">
            <v-icon icon="mdi-information-outline" size="16" />
            <span>
              {{ wishlistFetchMsg || tx("panel.steam.privacyGuideHint") }}
              <NuxtLink to="/rehber/steam-gizlilik">{{ tx("panel.steam.privacyGuide") }}</NuxtLink>
            </span>
          </p>

          <div class="to-play-filters-row">
            <div class="to-play-filters" role="tablist" :aria-label="tx('panel.toPlay.filterLabel')">
              <button
                type="button"
                :class="{ 'to-play-filter--on': listFilter === 'all' }"
                @click="listFilter = 'all'"
              >
                {{ tx("panel.toPlay.filterAll") }}
                <span>{{ allGamesCount }}</span>
              </button>
              <button
                type="button"
                :class="{ 'to-play-filter--on': listFilter === 'wishlist' }"
                :disabled="!wishlistOnlyCount"
                @click="listFilter = 'wishlist'"
              >
                <v-icon icon="mdi-steam" size="15" />
                {{ tx("panel.toPlay.filterWishlist") }}
                <span>{{ wishlistOnlyCount }}</span>
              </button>
              <button
                type="button"
                :class="{ 'to-play-filter--on': listFilter === 'manual' }"
                @click="listFilter = 'manual'"
              >
                {{ tx("panel.toPlay.filterManual") }}
                <span>{{ firestoreGames.length }}</span>
              </button>
            </div>

            <div
              v-if="allGamesCount > 0"
              class="to-play-filters to-play-filters--tba"
              role="tablist"
              :aria-label="tx('panel.toPlay.releaseFilterLabel')"
            >
              <button
                type="button"
                :class="{ 'to-play-filter--on': releaseFilter === 'tba' }"
                :disabled="!releaseCounts.tba"
                @click="toggleReleaseFilter('tba')"
              >
                {{ tx("panel.toPlay.releaseTba") }}
                <span>{{ releaseCounts.tba }}</span>
              </button>
            </div>
          </div>
        </template>

        <div
          v-else-if="allGamesCount > 0"
          class="to-play-filters-row"
        >
          <div
            class="to-play-filters to-play-filters--tba"
            role="tablist"
            :aria-label="tx('panel.toPlay.releaseFilterLabel')"
          >
            <button
              type="button"
              :class="{ 'to-play-filter--on': releaseFilter === 'tba' }"
              :disabled="!releaseCounts.tba"
              @click="toggleReleaseFilter('tba')"
            >
              {{ tx("panel.toPlay.releaseTba") }}
              <span>{{ releaseCounts.tba }}</span>
            </button>
          </div>
        </div>
      </div>

      <Admin_Bulk_Delete_Bar
        :active="bulkDeleteMode"
        :selected-count="selectedCount"
        :total-count="games.length"
        @select-all="selectAll(games)"
        @clear="clearSelection"
        @delete="bulkConfirmOpen = true"
        @cancel="exitBulkMode"
      />

      <PanelEmptyState
        v-if="!isLoading && games.length === 0"
        icon="mdi-playlist-play"
        :title="
          releaseFilter !== 'all'
            ? tx('panel.toPlay.releaseEmpty')
            : listFilter === 'wishlist'
              ? tx('panel.toPlay.filterWishlistEmpty')
              : tx('panel.empty.toPlay.title')
        "
        :description="
          releaseFilter !== 'all'
            ? tx('panel.toPlay.releaseEmptyBody')
            : listFilter === 'wishlist'
              ? tx('panel.toPlay.filterWishlistEmptyBody')
              : tx('panel.empty.toPlay.body')
        "
        :tips="emptyTips"
        :primary-action-text="tx('panel.empty.addGame')"
        @primary-action="isAddGame = true"
      />

      <template v-else>
        <Game_Card
          v-if="viewMode === 'card'"
          :loading="isLoading"
          :arr="paginatedItems"
          :onRowClick="handleRowClick"
          :bulk-delete-mode="bulkDeleteMode"
          :is-selected="isSelected"
          :on-toggle-select="toggleSelect"
        />

        <Admin_Game_List
          v-else-if="viewMode === 'list'"
          :loading="isLoading"
          :arr="paginatedItems"
          :onDeleteClick="bulkDeleteMode ? undefined : handleDeleteGame"
          :onRowClick="handleRowClick"
          :bulk-delete-mode="bulkDeleteMode"
          :is-selected="isSelected"
          :on-toggle-select="toggleSelect"
        />

        <Admin_Game_Table
          v-else
          :loading="isLoading"
          :arr="paginatedItems"
          :onDeleteClick="bulkDeleteMode ? undefined : handleDeleteGame"
          :onRowClick="handleRowClick"
          :bulk-delete-mode="bulkDeleteMode"
          :is-selected="isSelected"
          :on-toggle-select="toggleSelect"
        />

        <PanelListPagination
          v-model="page"
          v-model:page-size="pageSize"
          :page-count="pageCount"
          :page-size="pageSize"
          :total-count="totalCount"
        />
      </template>
    </v-col>
  </v-row>

  <PanelBulkDeleteConfirm
    v-model="bulkConfirmOpen"
    :count="selectedCount"
    :loading="isBulkDeleting"
    @confirm="confirmBulkDelete"
  />

  <Admin_Add_Game_Dialog
    v-model="isAddGame"
    v-model:search="searchGameText"
    theme="green"
    title="Oyun Ekle"
    subtitle="Bir ara oynamak istediğin oyunları ara ve backlog’a ekle"
    submit-text="Backlog’a ekle"
    :search-results="searchResults"
    :selected="selectedGamesAfterResearch"
    :loading="isSearchingGameLoading"
    :adding="isAddingToDb"
    @search="onSearchInput(searchGameText)"
    @toggle-select="selectGameAfterSearch"
    @submit="addGameToDb"
    @clear-selection="selectedGamesAfterResearch = []"
  />
</template>

<script lang="ts" setup>
import axios from "axios";
import _ from "lodash";
import { getDocs, deleteDoc, addDoc, serverTimestamp } from "firebase/firestore";
import Admin_Game_Table from "../common/Admin_Game_Table.vue";
import Admin_Game_List from "../common/Admin_Game_List.vue";
import Game_Card from "../common/Game_Card.vue";
import Admin_Add_Game_Dialog from "~/components/admin/Admin_Add_Game_Dialog.vue";
import Admin_Bulk_Delete_Bar from "~/components/common/Admin_Bulk_Delete_Bar.vue";
import PanelBulkDeleteConfirm from "~/components/panel/PanelBulkDeleteConfirm.vue";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelListSort, {
  type PanelSortMode,
} from "~/components/panel/PanelListSort.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/useAppLocale";
import {
  batchDeleteUserListGames,
  usePanelBulkEdit,
} from "~/composables/usePanelBulkEdit";
import { usePanelListPagination } from "~/composables/usePanelListPagination";
import { getGameReleaseDate } from "~/composables/data/handleData";
import { getGameTimestampMs } from "~/utils/gameYear";
import { isAbortError } from "~/utils/isAbortError";
import { gameDoc, gamesCollection } from "~/utils/channelOwnerGames";
import { openGameDetail } from "~/utils/openGameDetail";
import {
  extractSteamAppId,
  namesLikelyMatch,
} from "~/utils/steamMatch";

type ReleaseFilter = "all" | "tba";

const WISH_PREFIX = "wish-";

type WishlistApiItem = {
  appId: number;
  name: string;
  priority: number;
  added: number;
  headerUrl: string;
  reviewScore?: number | null;
  discountPct?: number;
};

const { $firestore } = useNuxtApp();
const display = useDisplay();
const _store = store();
const { tx } = useAppLocale();

const {
  bulkDeleteMode,
  selectedIds,
  selectedCount,
  isSelected,
  toggleBulkMode,
  exitBulkMode,
  toggleSelect,
  selectAll,
  clearSelection,
} = usePanelBulkEdit();

const bulkConfirmOpen = ref(false);
const isBulkDeleting = ref(false);

const smallScreen = computed(() => display.smAndDown.value);

const emptyTips = computed(() => [
  { icon: "mdi-steam", text: tx("panel.empty.toPlay.tipSteam") },
  { icon: "mdi-lightbulb-on-outline", text: tx("panel.empty.tipSearch") },
]);

const isLoading = ref(false);
const isAddGame = ref(false);
const isSearchingGameLoading = ref(false);
const isAddingToDb = ref(false);
const statusMsg = ref("");
const statusErr = ref(false);

const firestoreGames = ref<any[]>([]);
const wishlistOnly = ref<any[]>([]);
const dismissedWishlistAppIds = ref<Set<number>>(new Set());
const listFilter = ref<"all" | "wishlist" | "manual">("all");
const releaseFilter = ref<ReleaseFilter>("all");
/** Varsayılan: çıkış tarihi en yeni üstte (TBA en sonda) */
const sortMode = ref<PanelSortMode>("release-new");

const allGamesCount = computed(
  () => firestoreGames.value.length + wishlistOnly.value.length
);
const wishlistOnlyCount = computed(() => wishlistOnly.value.length);
const steamLinked = computed(() =>
  /^\d{17}$/.test(String(_store.user?.steamId || "").trim())
);

function releaseMs(g: any): number | null {
  const d = getGameReleaseDate(g);
  return d ? d.getTime() : null;
}

function releaseStatusOf(g: any): "released" | "tba" | "upcoming" {
  const ms = releaseMs(g);
  if (ms == null) return "tba";
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return ms > start.getTime() ? "upcoming" : "released";
}

function sortGamesList(list: any[]) {
  const mode = sortMode.value;
  if (mode === "release-new" || mode === "release-old") {
    const newestFirst = mode === "release-new";
    return [...list].sort((a, b) => {
      const am = releaseMs(a);
      const bm = releaseMs(b);
      if (am == null && bm == null) return 0;
      if (am == null) return 1; // TBA / tarihi yok → sonda
      if (bm == null) return -1;
      return newestFirst ? bm - am : am - bm;
    });
  }
  if (mode === "meta") {
    return _.sortBy(list, (g) => Number(g?.metacritic) || 0).reverse();
  }
  // added: en son eklenen üstte (wishlist’te date_added / priority)
  return _.sortBy(list, (g) => {
    if (g?._wishlistOnly) {
      const added = Number(g?.added || 0);
      if (added > 0) return added * 1000;
      return -(Number(g?.priority) || 9999);
    }
    return getGameTimestampMs(g) ?? 0;
  }).reverse();
}

const sourceGames = computed(() => {
  if (listFilter.value === "wishlist") return wishlistOnly.value;
  if (listFilter.value === "manual") return firestoreGames.value;
  return [...firestoreGames.value, ...wishlistOnly.value];
});

const releaseCounts = computed(() => {
  let tba = 0;
  for (const g of sourceGames.value) {
    if (releaseStatusOf(g) === "tba") tba += 1;
  }
  return { tba };
});

const games = computed(() => {
  let list = sourceGames.value;
  if (releaseFilter.value !== "all") {
    list = list.filter((g) => releaseStatusOf(g) === releaseFilter.value);
  }
  return sortGamesList(list);
});

const viewMode = ref<"card" | "list" | "table">("card");
const searchGameText = ref<string>("");
const searchResults = ref<any[]>([]);
const selectedGamesAfterResearch = ref<any[]>([]);

const {
  page,
  pageSize,
  pageCount,
  paginatedItems,
  totalCount,
  resetPage,
} = usePanelListPagination(games);

function toggleReleaseFilter(mode: "tba") {
  releaseFilter.value = releaseFilter.value === mode ? "all" : mode;
}

watch([listFilter, releaseFilter, sortMode], () => {
  resetPage();
});

watch(listFilter, () => {
  releaseFilter.value = "all";
});

function dismissStorageKey(uid: string) {
  return `to_play_dismissed_wishlist_${uid}`;
}

function loadDismissed(uid: string) {
  try {
    const raw = localStorage.getItem(dismissStorageKey(uid));
    const arr = raw ? (JSON.parse(raw) as number[]) : [];
    dismissedWishlistAppIds.value = new Set(
      (arr || []).map(Number).filter((n) => n > 0)
    );
  } catch {
    dismissedWishlistAppIds.value = new Set();
  }
}

function saveDismissed(uid: string) {
  localStorage.setItem(
    dismissStorageKey(uid),
    JSON.stringify([...dismissedWishlistAppIds.value])
  );
}

function dismissWishlistApp(appId: number) {
  if (!appId) return;
  const uid = _store.user?.uid;
  dismissedWishlistAppIds.value.add(appId);
  if (uid) saveDismissed(uid);
  wishlistOnly.value = wishlistOnly.value.filter(
    (g) => Number(g.steamAppId) !== appId
  );
}

function isWishlistOnlyItem(game: any) {
  return (
    Boolean(game?._wishlistOnly) ||
    String(game?.firestoreId || "").startsWith(WISH_PREFIX)
  );
}

function gameAlreadyInList(list: any[], candidate: any) {
  const candAppId =
    extractSteamAppId(candidate) ||
    Number(candidate?.steamAppId || candidate?.appId || 0) ||
    null;
  const candId =
    candidate?.id != null && candidate.id !== ""
      ? String(candidate.id)
      : null;
  const candName = String(candidate?.name || "").trim();

  return list.some((g) => {
    if (candId && g?.id != null && String(g.id) === candId) return true;
    const gApp = extractSteamAppId(g) || Number(g?.steamAppId || 0) || null;
    if (candAppId && gApp && Number(candAppId) === Number(gApp)) return true;
    if (candName && g?.name && namesLikelyMatch(candName, String(g.name))) {
      return true;
    }
    return false;
  });
}

function mapWishlistItem(item: WishlistApiItem) {
  const portrait = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${item.appId}/library_600x900.jpg`;
  return {
    firestoreId: `${WISH_PREFIX}${item.appId}`,
    id: `steam_${item.appId}`,
    name: item.name,
    steamAppId: item.appId,
    cover_image: portrait,
    background_image: item.headerUrl || portrait,
    headerUrl: item.headerUrl,
    source: "steam_wishlist",
    _wishlistOnly: true,
    released: null,
    priority: item.priority,
    added: item.added,
  };
}

function showStatus(msg: string, err = false) {
  statusMsg.value = msg;
  statusErr.value = err;
  window.setTimeout(() => {
    if (statusMsg.value === msg) statusMsg.value = "";
  }, 4200);
}

const getGames = async () => {
  if (!_store.user?.uid || !$firestore) return;

  try {
    isLoading.value = true;
    loadDismissed(_store.user.uid);

    const gamesCol = gamesCollection(
      $firestore,
      _store.user.uid,
      "to_play_games"
    );
    const gamesSnapshot = await getDocs(gamesCol);

    const gamesList = gamesSnapshot.docs.map((docSnap) => ({
      firestoreId: docSnap.id,
      ...docSnap.data(),
    }));

    firestoreGames.value = gamesList;
    await mergeSteamWishlist();
  } catch (error) {
    if (!isAbortError(error)) console.error("Error getting games:", error);
  } finally {
    setTimeout(() => {
      isLoading.value = false;
    }, 250);
  }
};

const wishlistFetchMsg = ref("");

async function mergeSteamWishlist() {
  const steamId = String(_store.user?.steamId || "").trim();
  wishlistFetchMsg.value = "";
  if (!/^\d{17}$/.test(steamId)) {
    wishlistOnly.value = [];
    return;
  }

  try {
    const res = await $fetch<{
      success?: boolean;
      data?: { items?: WishlistApiItem[] };
      message?: string;
    }>("/api/steam/wishlist", { query: { steamId } });

    const items = res?.data?.items || [];
    if (!items.length) {
      wishlistOnly.value = [];
      wishlistFetchMsg.value =
        res?.message || tx("panel.toPlay.wishlistEmptyHint");
      return;
    }

    const extras = items
      .filter((item) => {
        if (!item?.appId || !item?.name) return false;
        if (dismissedWishlistAppIds.value.has(item.appId)) return false;
        return !gameAlreadyInList(firestoreGames.value, {
          name: item.name,
          steamAppId: item.appId,
          id: `steam_${item.appId}`,
        });
      })
      .map(mapWishlistItem);

    wishlistOnly.value = extras;
    if (!extras.length && items.length) {
      wishlistFetchMsg.value = tx("panel.toPlay.wishlistAllInList");
    }
  } catch (error: any) {
    if (!isAbortError(error)) {
      console.error("Wishlist merge failed:", error);
    }
    wishlistOnly.value = [];
    wishlistFetchMsg.value =
      error?.data?.message || error?.message || tx("panel.toPlay.wishlistFail");
  }
}

const onSearchInput = (value: string | null) => {
  searchGames(String(value ?? "").trim());
};

const searchGames = _.debounce(async (value: string) => {
  if (!value || value.length < 3) {
    searchResults.value = [];
    return;
  }

  try {
    isSearchingGameLoading.value = true;
    const response = await axios.get("/api/search-games", {
      params: { search: value, page: 1 },
    });
    searchResults.value = response.data.results || [];
  } catch (error) {
    console.error("Error searching games:", error);
  } finally {
    isSearchingGameLoading.value = false;
  }
}, 500);

const selectGameAfterSearch = (item: any) => {
  const exists = selectedGamesAfterResearch.value.some(
    (game: any) => game.id === item.id
  );

  if (exists) {
    selectedGamesAfterResearch.value = selectedGamesAfterResearch.value.filter(
      (game: any) => game.id !== item.id
    );
  } else {
    selectedGamesAfterResearch.value.push(item);
  }
};

const addGameToDb = async () => {
  if (
    !_store.user?.uid ||
    !$firestore ||
    selectedGamesAfterResearch.value.length === 0
  ) {
    return;
  }

  try {
    isAddingToDb.value = true;
    const gamesCol = gamesCollection(
      $firestore,
      _store.user.uid,
      "to_play_games"
    );

    const existing = games.value;
    const toAdd: any[] = [];
    let skipped = 0;

    for (const game of selectedGamesAfterResearch.value) {
      if (gameAlreadyInList(existing, game) || gameAlreadyInList(toAdd, game)) {
        skipped += 1;
        continue;
      }
      toAdd.push(game);
    }

    for (const game of toAdd) {
      const appId = extractSteamAppId(game);
      await addDoc(gamesCol, {
        ...game,
        ...(appId ? { steamAppId: appId } : {}),
        createdAt: serverTimestamp(),
      });
      if (appId && dismissedWishlistAppIds.value.has(appId)) {
        dismissedWishlistAppIds.value.delete(appId);
        saveDismissed(_store.user.uid);
      }
    }

    selectedGamesAfterResearch.value = [];
    searchGameText.value = "";
    searchResults.value = [];
    isAddGame.value = false;

    if (toAdd.length && skipped) {
      showStatus(
        tx("panel.toPlay.addedWithSkip")
          .replace("{added}", String(toAdd.length))
          .replace("{skipped}", String(skipped))
      );
    } else if (!toAdd.length && skipped) {
      showStatus(tx("panel.toPlay.allDuplicates"), true);
    } else if (toAdd.length) {
      showStatus(
        tx("panel.toPlay.addedOk").replace("{n}", String(toAdd.length))
      );
    }

    await getGames();
  } catch (error) {
    console.error("Error adding game:", error);
    showStatus(tx("panel.toPlay.addFail"), true);
  } finally {
    isAddingToDb.value = false;
  }
};

const handleRowClick = (item: any) => {
  if (bulkDeleteMode.value) return;
  openGameDetail(item);
};

const handleDeleteGame = async (game: any) => {
  if (!_store.user?.uid) return;

  if (isWishlistOnlyItem(game)) {
    const appId = Number(game.steamAppId || 0);
    dismissWishlistApp(appId);
    return;
  }

  if (!$firestore || !game.firestoreId) return;

  try {
    await deleteDoc(
      gameDoc($firestore, _store.user.uid, "to_play_games", game.firestoreId)
    );
    const appId = extractSteamAppId(game);
    if (appId) dismissWishlistApp(appId);
    await getGames();
  } catch (error) {
    console.error("Error deleting game:", error);
  }
};

const confirmBulkDelete = async () => {
  if (!_store.user?.uid || !selectedIds.value.length) return;

  try {
    isBulkDeleting.value = true;
    const wishIds = selectedIds.value.filter((id) =>
      String(id).startsWith(WISH_PREFIX)
    );
    const firestoreIds = selectedIds.value.filter(
      (id) => !String(id).startsWith(WISH_PREFIX)
    );

    for (const id of wishIds) {
      const appId = Number(String(id).replace(WISH_PREFIX, ""));
      dismissWishlistApp(appId);
    }

    if (firestoreIds.length && $firestore) {
      const doomed = firestoreGames.value.filter((g) =>
        firestoreIds.includes(g.firestoreId)
      );
      await batchDeleteUserListGames(
        $firestore,
        _store.user.uid,
        "to_play_games",
        firestoreIds
      );
      for (const g of doomed) {
        const appId = extractSteamAppId(g);
        if (appId) dismissWishlistApp(appId);
      }
    }

    bulkConfirmOpen.value = false;
    exitBulkMode();
    await getGames();
  } catch (error) {
    console.error("Error bulk deleting games:", error);
  } finally {
    isBulkDeleting.value = false;
  }
};

onMounted(() => {
  getGames();
});
</script>

<style scoped>
@import "~/assets/css/main.css";

.to-play-status {
  margin: 0 0 0.75rem;
  padding: 0.65rem 0.85rem;
  border-radius: 0.7rem;
  border: 1px solid rgba(105, 240, 174, 0.28);
  background: rgba(105, 240, 174, 0.08);
  color: #b9f6ca;
  font-size: 0.86rem;
  font-weight: 650;
}

.to-play-status--err {
  border-color: rgba(239, 154, 154, 0.35);
  background: rgba(239, 83, 80, 0.1);
  color: #ef9a9a;
}

.to-play-toolbar {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  margin: 0 0 0.95rem;
}

.to-play-wish-hint {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgba(102, 192, 244, 0.35);
  background: rgba(27, 40, 56, 0.65);
  color: #c7d5e0;
  font-size: 0.78rem;
  font-weight: 700;
  width: fit-content;
  max-width: 100%;
}

.to-play-wish-hint--muted {
  border-radius: 0.75rem;
  max-width: 40rem;
  line-height: 1.4;
  font-weight: 650;
  color: #94a3b8;
}

.to-play-wish-hint a {
  color: #66c0f4;
  font-weight: 800;
  text-decoration: none;
  margin-left: 0.25rem;
}

.to-play-filters-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
}

.to-play-filters {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  padding: 0.25rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  width: fit-content;
  max-width: 100%;
}

.to-play-filters--tba {
  border-color: rgba(255, 213, 79, 0.28);
}

.to-play-filters--tba .to-play-filter--on {
  background: rgba(255, 213, 79, 0.18) !important;
  color: #ffe082 !important;
}

.to-play-filters--tba .to-play-filter--on span {
  background: rgba(255, 213, 79, 0.28) !important;
  color: #fff8e1 !important;
}

.to-play-filters button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 0;
  background: transparent;
  color: #94a3b8;
  font-weight: 750;
  font-size: 0.8rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  cursor: pointer;
}

.to-play-filters button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.to-play-filters button span {
  display: inline-flex;
  min-width: 1.25rem;
  justify-content: center;
  padding: 0.05rem 0.35rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  font-size: 0.72rem;
  font-weight: 850;
}

.to-play-filter--on {
  background: rgba(102, 192, 244, 0.2) !important;
  color: #e8f4fc !important;
}

.to-play-filter--on span {
  background: rgba(102, 192, 244, 0.28) !important;
  color: #fff;
}
</style>
