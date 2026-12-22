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
        <PanelPageTitle :text="tt('Radarımdaki oyunlar')" compact />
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
        <div v-if="!isLoading && games.length" class="radar-tools">
          <div v-if="isOwner" class="radar-demo">
            <v-icon icon="mdi-flask-outline" size="15" />
            <span>{{ tt("Alev demosu") }}</span>
            <button
              v-for="d in DEMO_DAYS"
              :key="d.days ?? 'off'"
              type="button"
              class="radar-chip"
              :class="{ 'radar-chip--on': demoDays === d.days }"
              @click="demoDays = d.days"
            >
              {{ tt(d.label) }}
            </button>
          </div>
          <div class="radar-filter" role="tablist">
            <button
              v-for="k in FILTERS"
              :key="k"
              type="button"
              role="tab"
              class="radar-chip"
              :class="[`radar-chip--${k}`, { 'radar-chip--on': filter === k }]"
              :aria-selected="filter === k"
              :disabled="k !== 'all' && !sectionCounts[k]"
              @click="filter = k"
            >
              <v-icon :icon="k === 'all' ? 'mdi-view-grid-outline' : SECTION_META[k].icon" size="14" />
              {{ k === "all" ? tt("Tümü") : tt(SECTION_META[k].short) }}
              <b>{{ k === "all" ? games.length : sectionCounts[k] }}</b>
            </button>
          </div>
        </div>
        <PanelRadarList v-if="isLoading" loading :arr="[]" />
        <section
          v-for="sec in sections"
          v-else
          :key="sec.key"
          class="radar-sec"
          :class="`radar-sec--${sec.key}`"
        >
          <header class="radar-sec__head">
            <v-icon :icon="SECTION_META[sec.key].icon" size="18" />
            <h2>{{ tt(SECTION_META[sec.key].title) }}</h2>
            <span class="radar-sec__count">{{ sectionCounts[sec.key] }}</span>
          </header>
          <PanelRadarList
            :arr="sec.items"
            :tone="sec.key"
            :demo-days="sec.key === 'upcoming' ? demoDays : null"
            :prices="radarPrices"
            :on-delete-click="bulkDeleteMode ? undefined : handleDeleteGame"
            :bulk-delete-mode="bulkDeleteMode"
            :is-selected="isSelected"
            :on-toggle-select="toggleSelect"
          />
        </section>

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
    :existing="games"
    :loading="isSearchingGameLoading"
    :adding="isAddingToDb"
    @search="onSearchInput(searchGameText)"
    @toggle-select="selectGameAfterSearch"
    @submit="addGameToDb"
    @clear-selection="selectedGamesAfterResearch = []"
  />

</template>

<script lang="ts" setup>
import { getListDocs, removeListGame } from "~/utils/games/listStore";
import axios from "axios";
import _ from "lodash";
import { serverTimestamp } from "~/data/docs";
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
import { resolveGameReleaseIso } from "~/utils/games/upcomingGames";
import { groupRadar, radarSection, sortRadar, type RadarSectionKey } from "~/utils/games/radarSections";
import { listHasGame } from "~/utils/games/sameGame";
import { addListOnce } from "~/utils/games/listDupes";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";

const { $db } = useNuxtApp();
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

/** Sağ üstteki bölüm filtresi */
type RadarFilter = "all" | RadarSectionKey;
const FILTERS: RadarFilter[] = ["all", "upcoming", "tba", "released"];
const filter = ref<RadarFilter>("all");
const filteredGames = computed(() =>
  filter.value === "all" ? games.value : games.value.filter((g) => radarSection(resolveGameReleaseIso(g)) === filter.value)
);
watch(filter, () => {
  page.value = 1;
});

/** Owner'a alev demosu: ilk yaklaşan kart seçilen gün kadar kalmış gibi görünür */
const isOwner = computed(() => isChannelOwner(_store.user?.uid));
const DEMO_DAYS: { days: number | null; label: string }[] = [
  { days: 15, label: "15 gün" },
  { days: 7, label: "7 gün" },
  { days: 1, label: "Son gün" },
  { days: null, label: "Kapat" },
];
const demoDays = ref<number | null>(null);

const {
  page,
  pageSize,
  pageCount,
  paginatedItems,
  totalCount,
} = usePanelListPagination(filteredGames);

const { prices: radarPrices } = useRadarPrices(paginatedItems);

/** Bölümler: yaklaşanlar (en yakın üstte) → çıkanlar (en yeni üstte) → tarihi belli olmayanlar.
 * Çıkmış oyun radardan silinmez; kullanıcı çıkmış bir oyunu da ekleyebilir. */
const SECTION_META: Record<RadarSectionKey, { title: string; short: string; icon: string }> = {
  upcoming: { title: "Yaklaşanlar", short: "Yaklaşanlar", icon: "mdi-rocket-launch-outline" },
  released: { title: "Çıkanlar", short: "Çıkanlar", icon: "mdi-check-decagram-outline" },
  tba: { title: "Çıkış tarihi belli olmayanlar", short: "Tarihi belli olmayanlar", icon: "mdi-calendar-question" },
};
const isoOf = (g: any) => resolveGameReleaseIso(g);
const sections = computed(() => groupRadar(paginatedItems.value as any[], isoOf));
const sectionCounts = computed(() => {
  const c: Record<RadarSectionKey, number> = { upcoming: 0, released: 0, tba: 0 };
  for (const g of games.value) c[radarSection(isoOf(g))]++;
  return c;
});

const getGames = async () => {
  if (!_store.user?.uid || !$db) return;

  try {
    isLoading.value = true;
    const gamesSnapshot = await getListDocs(_store.user.uid, "upcoming_games");

    const gamesList = gamesSnapshot.docs.map((doc) => ({
      firestoreId: doc.id,
      ...doc.data(),
    }));

    games.value = sortRadar(gamesList as any[], isoOf);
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
  if (!_store.user?.uid || !$db || selectedGamesAfterResearch.value.length === 0) return;

  try {
    isAddingToDb.value = true;
    
    const isPublic = Boolean(_store.user?.activityPublic);
    const added: any[] = [];
    for (const game of selectedGamesAfterResearch.value) {
      // Aynı oyun ikinci kez eklenmez: listede varsa atla, sabit kimlikle "yoksa yaz"
      if (listHasGame([...games.value, ...added], game)) continue;
      const wrote = await addListOnce($db, _store.user.uid, "upcoming_games", game, {
        ...game,
        createdAt: serverTimestamp(),
      });
      if (!wrote) continue;
      added.push(game);
      await logPanelActivity($db, _store.user.uid, {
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
  if (!_store.user?.uid || !$db || !game.firestoreId) return;
  if (!confirm(tt(`“{0}” radardan kaldırılsın mı?`, [game.name]))) return;

  try {
    await removeListGame(_store.user.uid, "upcoming_games", game.firestoreId);
    await getGames();
  } catch (error) {
    console.error("Error deleting game:", error);
  }
};

const confirmBulkDelete = async () => {
  if (!_store.user?.uid || !$db || !selectedIds.value.length) return;

  try {
    isBulkDeleting.value = true;
    await batchDeleteUserListGames(
      $db,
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
<style scoped>
.radar-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.6rem 1rem; margin: 0.2rem 0 1rem; }
.radar-filter, .radar-demo { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem; }
.radar-demo { margin-right: auto; font-size: 0.75rem; font-weight: 750; color: rgb(var(--v-theme-on-surface) / 0.6); }
.radar-chip { --tone: #69f0ae; display: inline-flex; align-items: center; gap: 0.35rem; min-height: 2rem; padding: 0.25rem 0.7rem; border-radius: 999px; border: 1px solid rgb(var(--v-theme-on-surface) / 0.14); background: rgb(var(--v-theme-on-surface) / 0.04); color: rgb(var(--v-theme-on-surface) / 0.8); font: inherit; font-size: 0.78rem; font-weight: 750; cursor: pointer; transition: background 0.15s, border-color 0.15s, color 0.15s; }
.radar-chip b { font-weight: 850; opacity: 0.7; }
.radar-chip:hover:not(:disabled) { border-color: color-mix(in srgb, var(--tone) 50%, transparent); }
.radar-chip:disabled { opacity: 0.4; cursor: default; }
.radar-chip--upcoming { --tone: #fb923c; }
.radar-chip--released { --tone: #4ade80; }
.radar-chip--tba { --tone: #94a3b8; }
.radar-demo .radar-chip { --tone: #ff5a1f; min-height: 1.75rem; padding: 0.15rem 0.6rem; font-size: 0.72rem; }
.radar-chip--on { border-color: color-mix(in srgb, var(--tone) 70%, transparent); background: color-mix(in srgb, var(--tone) 16%, transparent); color: var(--tone); }
:global(.panel-shell[data-theme="light"] .radar-chip--upcoming) { --tone: #ea580c; }
:global(.panel-shell[data-theme="light"] .radar-chip--released) { --tone: #16a34a; }
:global(.panel-shell[data-theme="light"] .radar-chip--tba) { --tone: #64748b; }
@media (max-width: 599px) { .radar-tools { justify-content: flex-start; } .radar-demo { margin-right: 0; } }
.radar-sec { --tone: #fb923c; display: grid; gap: 0.7rem; margin-bottom: 1.6rem; }
.radar-sec--released { --tone: #4ade80; }
.radar-sec--tba { --tone: #94a3b8; }
.radar-sec__head { display: flex; align-items: center; gap: 0.5rem; color: var(--tone); }
.radar-sec__head h2 { margin: 0; font-size: 1rem; font-weight: 900; letter-spacing: 0.01em; }
.radar-sec__count { display: inline-grid; place-items: center; min-width: 1.5rem; height: 1.5rem; padding: 0 0.45rem; border-radius: 999px; font-size: 0.75rem; font-weight: 800; background: color-mix(in srgb, var(--tone) 16%, transparent); }
:global(.panel-shell[data-theme="light"] .radar-sec--upcoming) { --tone: #ea580c; }
:global(.panel-shell[data-theme="light"] .radar-sec--released) { --tone: #16a34a; }
:global(.panel-shell[data-theme="light"] .radar-sec--tba) { --tone: #64748b; }
</style>
