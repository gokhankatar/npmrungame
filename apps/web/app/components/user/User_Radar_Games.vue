<template>
  <v-row class="d-flex justify-center align-center mx-auto mt-5 mt-lg-10">
    <v-col
      cols="12"
      lg="10"
      class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center ga-3"
    >
      <div
        class="d-flex align-center justify-start ga-2 ga-lg-5 mt-2 mt-lg-5"
      >
        <PanelPageTitle :text="tt('Radarımdaki oyunlar')" />
      </div>

      <PanelListActions
        :games="games"
        :title="tt('Radarımdaki oyunlar')"
        file-name="radar-oyunlari"
        :can-export="false"
        :editing="bulkDeleteMode"
        :edit-disabled="!games.length"
        @add="isAddGame = true"
        @edit="toggleBulkMode"
      />
    </v-col>

    <v-col cols="12" lg="10">
      <SteamWishlistSuggestions :radar-games="games" @added="getGames" />
      <PsnWishlistSuggestions :radar-games="games" @added="getGames" />
      <FriendRadarSuggest :radar-games="games" @added="getGames" />

      <OwnerRadarSuggest
        :empty="!isLoading && games.length === 0"
        :loading-user-list="isLoading"
        @added="getGames"
      />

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
        icon="mdi-radar"
        :title="tx('panel.empty.radar.title')"
        :description="tx('panel.empty.radar.body')"
        :tips="emptyTips"
        :primary-action-text="tx('panel.empty.addGame')"
        @primary-action="isAddGame = true"
      />

      <template v-else>
        <PanelRadarList
          :loading="isLoading"
          :arr="paginatedItems"
          :prices="radarPrices"
          :on-delete-click="bulkDeleteMode ? undefined : handleDeleteGame"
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
    :title="tt('Oyun Ekle')"
    :subtitle="tt('Çıkmasını beklediğin oyunları ara ve radara ekle')"
    :submit-text="tt('Radara ekle')"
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
import Admin_Add_Game_Dialog from "~/components/admin/Admin_Add_Game_Dialog.vue";
import Admin_Bulk_Delete_Bar from "~/components/common/Admin_Bulk_Delete_Bar.vue";
import PanelBulkDeleteConfirm from "~/components/panel/PanelBulkDeleteConfirm.vue";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelRadarList from "~/components/panel/PanelRadarList.vue";
import SteamWishlistSuggestions from "~/components/panel/SteamWishlistSuggestions.vue";
import PsnWishlistSuggestions from "~/components/panel/PsnWishlistSuggestions.vue";
import FriendRadarSuggest from "~/components/panel/FriendRadarSuggest.vue";
import OwnerRadarSuggest from "~/components/panel/OwnerRadarSuggest.vue";
import { resolveGameCardImage } from "~/composables/data/handleData";
import { logPanelActivity } from "~/utils/panel/panelActivity";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useRadarPrices } from "~/composables/games/useRadarPrices";
import {
  batchDeleteUserListGames,
  usePanelBulkEdit,
} from "~/composables/panel/usePanelBulkEdit";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import { isAbortError } from "~/utils/common/isAbortError";
import { gameDoc, gamesCollection } from "~/utils/games/channelOwnerGames";
import {
  parseReleaseDate,
  resolveGameReleaseIso,
  shouldPruneFromRadar,
} from "~/utils/games/upcomingGames";

const { $firestore } = useNuxtApp();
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

const emptyTips = computed(() => [
  { icon: "mdi-lightbulb-on-outline", text: tx("panel.empty.tipSearch") },
]);

const isLoading = ref(false);
const isAddGame = ref(false);
const isSearchingGameLoading = ref(false);
const isAddingToDb = ref(false);

const games = ref<any[]>([]);
const searchGameText = ref<string>("");
const searchResults = ref<any[]>([]);
const selectedGamesAfterResearch = ref<any[]>([]);

const {
  page,
  pageSize,
  pageCount,
  paginatedItems,
  totalCount,
} = usePanelListPagination(games);

const { prices: radarPrices } = useRadarPrices(paginatedItems);

function sortRadarGames(list: any[]) {
  return [...list].sort((a, b) => {
    const aIso = resolveGameReleaseIso(a);
    const bIso = resolveGameReleaseIso(b);
    if (!aIso && !bIso) return 0;
    if (!aIso) return 1;
    if (!bIso) return -1;
    return parseReleaseDate(aIso).getTime() - parseReleaseDate(bIso).getTime();
  });
}

const pruneExpiredRadarGames = async (list: any[]) => {
  if (!_store.user?.uid || !$firestore) return list;

  const expired = list.filter((g) => shouldPruneFromRadar(g));
  if (!expired.length) return list;

  await Promise.all(
    expired.map((g) =>
      deleteDoc(
        gameDoc($firestore, _store.user!.uid, "upcoming_games", g.firestoreId)
      ).catch((err) => {
        console.error("Radar prune delete failed:", g?.name, err);
      })
    )
  );

  const expiredIds = new Set(expired.map((g) => g.firestoreId));
  return list.filter((g) => !expiredIds.has(g.firestoreId));
};

const getGames = async () => {
  if (!_store.user?.uid || !$firestore) return;

  try {
    isLoading.value = true;
    const gamesCol = gamesCollection(
      $firestore,
      _store.user.uid,
      "upcoming_games"
    );
    const gamesSnapshot = await getDocs(gamesCol);

    const gamesList = gamesSnapshot.docs.map((doc) => ({
      firestoreId: doc.id,
      ...doc.data(),
    }));

    const kept = await pruneExpiredRadarGames(gamesList);
    // En yakın çıkış üstte
    games.value = sortRadarGames(kept);
  } catch (error) {
    if (!isAbortError(error)) console.error("Error getting games:", error);
  } finally {
    setTimeout(() => {
      isLoading.value = false;
    }, 250);
  }
};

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
  const exists = selectedGamesAfterResearch.value.some((game: any) => game.id === item.id);

  if (exists) {
    selectedGamesAfterResearch.value = selectedGamesAfterResearch.value.filter(
      (game: any) => game.id !== item.id
    );
  } else {
    selectedGamesAfterResearch.value.push(item);
  }
};

const addGameToDb = async () => {
  if (!_store.user?.uid || !$firestore || selectedGamesAfterResearch.value.length === 0) return;

  try {
    isAddingToDb.value = true;
    const gamesCol = gamesCollection(
      $firestore,
      _store.user.uid,
      "upcoming_games"
    );

    const isPublic = Boolean(_store.user?.activityPublic);
    for (const game of selectedGamesAfterResearch.value) {
      await addDoc(gamesCol, {
        ...game,
        createdAt: serverTimestamp(),
      });
      await logPanelActivity($firestore, _store.user.uid, {
        type: "radar_add",
        title: "Radara eklendi",
        gameName: game.name,
        cover: resolveGameCardImage(game) || null,
        isPublic,
      });
    }

    selectedGamesAfterResearch.value = [];
    searchGameText.value = "";
    searchResults.value = [];
    isAddGame.value = false;
    await getGames();
  } catch (error) {
    console.error("Error adding game:", error);
  } finally {
    isAddingToDb.value = false;
  }
};

const handleDeleteGame = async (game: any) => {
  if (!_store.user?.uid || !$firestore || !game.firestoreId) return;
  if (!confirm(tt(`“{0}” radardan kaldırılsın mı?`, [game.name]))) return;

  try {
    await deleteDoc(
      gameDoc($firestore, _store.user.uid, "upcoming_games", game.firestoreId)
    );
    await getGames();
  } catch (error) {
    console.error("Error deleting game:", error);
  }
};

const confirmBulkDelete = async () => {
  if (!_store.user?.uid || !$firestore || !selectedIds.value.length) return;

  try {
    isBulkDeleting.value = true;
    await batchDeleteUserListGames(
      $firestore,
      _store.user.uid,
      "upcoming_games",
      selectedIds.value
    );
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
