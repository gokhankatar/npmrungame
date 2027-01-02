<template>
  <v-row class="d-flex justify-center align-center mx-auto mt-5 mt-lg-10">
    <v-col cols="12" lg="10" class="d-flex flex-column flex-sm-row justify-space-between align-start align-sm-center ga-3">
      <div
        class="d-flex align-center justify-start ga-2 ga-lg-5 mt-2 mt-lg-5"
      >
        <PanelPageTitle :text="tt('Bu yıl bitirdiklerim')" compact />
      </div>

      <div class="d-flex align-center flex-wrap justify-start justify-sm-end ga-2 w-100 w-sm-auto">
        <PanelListSearch
          v-if="games.length > SEARCH_MIN_GAMES || listSearch"
          v-model="listSearch"
          :placeholder="tx('panel.listSearch.placeholder')"
          :aria-label="tx('panel.listSearch.aria')"
        />
        <PanelListSort
          v-if="games.length || isLoading"
          v-model="sortMode"
          show-finished
        />
      </div>
    </v-col>

    <v-col cols="12" lg="10">
      <article class="year-goal-card">
        <div class="year-goal-card__main">
          <div class="year-goal-card__copy">
            <p class="year-goal-card__eyebrow default-title-letter mb-1">
              {{ new Date().getFullYear() }} {{ tt("hedefi") }}
            </p>
            <p class="year-goal-card__value default-title-letter mb-0">
              <strong>{{ games.length }}</strong>
              <span>/ {{ yearlyGameGoal }}</span>
            </p>
            <p class="year-goal-card__sub default-title-letter mb-0">
              <template v-if="goalRemaining > 0">
                {{ tt("Hedefe") }} <strong>{{ goalRemaining }}</strong> {{ tt("oyun kaldı · %") }}{{ goalPct }}
              </template>
              <template v-else>
                {{ tt("Hedefi yakaladın · %") }}{{ goalPct }}
              </template>
            </p>
          </div>
          <v-btn
            variant="outlined"
            color="#ffc448"
            size="small"
            rounded="pill"
            class="text-capitalize default-title-letter"
            prepend-icon="mdi-target"
            :text="tt('Hedefi düzenle')"
            :ripple="false"
            @click="openGoalDialog"
          />
        </div>
        <div
          class="year-goal-card__bar"
          role="presentation"
          :style="{ '--pct': `${goalPct}%` }"
        >
          <span class="year-goal-card__bar-fill" />
        </div>
      </article>

      <Admin_Bulk_Delete_Bar
        :active="bulkDeleteMode"
        :selected-count="selectedCount"
        :total-count="games.length"
        @select-all="selectAll(games)"
        @clear="clearSelection"
        @delete="bulkConfirmOpen = true"
        @cancel="exitBulkMode"
      />

      <PanelListEmpty v-if="!isLoading && games.length === 0" kind="year" :games="older" :last-year="lastYear" />

      <PanelEmptyState
        v-else-if="!isLoading && listSearch.trim() && filteredGames.length === 0"
        icon="mdi-magnify"
        :title="tx('panel.listSearch.emptyTitle')"
        :description="tx('panel.listSearch.emptyBody')"
        :primary-action-text="tx('panel.listSearch.clear')"
        @primary-action="listSearch = ''"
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

  <v-dialog v-model="goalDialog" max-width="420" scrim="black">
    <v-card class="year-goal-dialog" rounded="xl">
      <div class="year-goal-dialog__head">
        <div>
          <p class="year-goal-dialog__eyebrow default-title-letter mb-1">
            {{ new Date().getFullYear() }}
          </p>
          <h2 class="year-goal-dialog__title default-title-letter mb-0">
            {{ tt("Yıllık hedef") }}
          </h2>
        </div>
        <v-btn
          icon="mdi-close"
          variant="text"
          size="small"
          :ripple="false"
          @click="goalDialog = false"
        />
      </div>
      <div class="year-goal-dialog__body">
        <p class="year-goal-dialog__hint default-title-letter">
          {{ tt("Bu yıl kaç oyun bitirmeyi hedefliyorsun? (varsayılan") }} {{ DEFAULT_YEARLY_GAME_GOAL }})
        </p>
        <v-text-field
          v-model.number="draftGoal"
          type="number"
          :min="MIN_YEARLY_GAME_GOAL"
          :max="MAX_YEARLY_GAME_GOAL"
          :label="tt('Hedef oyun sayısı')"
          variant="outlined"
          rounded="lg"
          color="#ffc448"
          density="compact"
          hide-details="auto"
          class="default-title-letter"
        />
      </div>
      <div class="year-goal-dialog__foot">
        <v-btn
          variant="text"
          class="text-capitalize"
          :text="tt('Vazgeç')"
          :ripple="false"
          @click="goalDialog = false"
        />
        <v-btn
          color="#ffc448"
          variant="flat"
          rounded="pill"
          class="text-black text-capitalize default-title-letter"
          :text="tt('Kaydet')"
          :loading="savingGoal"
          :ripple="false"
          @click="saveGoal"
        />
      </div>
    </v-card>
  </v-dialog>

</template>

<script lang="ts" setup>
import { getListDocs, removeListGame } from "~/utils/games/listStore";
import _ from "lodash";
import Admin_Game_Table from "../common/Admin_Game_Table.vue";
import Admin_Game_List from "../common/Admin_Game_List.vue";
import Game_Card from "../common/Game_Card.vue";
import Admin_Bulk_Delete_Bar from "~/components/common/Admin_Bulk_Delete_Bar.vue";
import PanelBulkDeleteConfirm from "~/components/panel/PanelBulkDeleteConfirm.vue";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelListSearch from "~/components/panel/PanelListSearch.vue";
import { normalizeGameName } from "~/utils/platforms/steamMatch";
import PanelListSort, {
  type PanelSortMode,
} from "~/components/panel/PanelListSort.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import {
  batchDeleteUserListGames,
  usePanelBulkEdit,
} from "~/composables/panel/usePanelBulkEdit";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import { isAbortError } from "~/utils/common/isAbortError";
import { getFinishedMs, getGameTimestampMs, isFinishedThisYear } from "~/utils/games/gameYear";
import {
  DEFAULT_YEARLY_GAME_GOAL,
  MAX_YEARLY_GAME_GOAL,
  MIN_YEARLY_GAME_GOAL,
  yearlyGoalProgressPct,
} from "~/utils/games/yearlyGoal";

const { $db } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const {
  yearlyGameGoal,
  patchProfile,
  saving: savingGoal,
} = useUserProfile();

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

const isLoading = ref(false);

const games = ref<any[]>([]);
const sortMode = ref<PanelSortMode>("finished");
const viewMode = ref<"card" | "list" | "table">("card");

// Arama kutusu yalnızca liste kalabalıklaşınca (10'dan fazla oyun) görünür
const SEARCH_MIN_GAMES = 10;
const listSearch = ref("");

const filteredGames = computed(() => {
  const q = normalizeGameName(listSearch.value);
  if (!q) return games.value;
  return games.value.filter((g) => {
    const name = normalizeGameName(String(g?.name || ""));
    if (name.includes(q)) return true;
    const year = String(g?.released || g?.releaseDate || "").slice(0, 4);
    return !!year && year.includes(listSearch.value.trim());
  });
});

watch(listSearch, () => {
  page.value = 1;
});

const goalDialog = ref(false);
const draftGoal = ref(DEFAULT_YEARLY_GAME_GOAL);

const goalPct = computed(() =>
  yearlyGoalProgressPct(games.value.length, yearlyGameGoal.value)
);
const goalRemaining = computed(() =>
  Math.max(0, yearlyGameGoal.value - games.value.length)
);

function openGoalDialog() {
  draftGoal.value = yearlyGameGoal.value;
  goalDialog.value = true;
}

async function saveGoal() {
  try {
    await patchProfile({ yearlyGameGoal: Number(draftGoal.value) });
    goalDialog.value = false;
  } catch (e) {
    console.error("Save yearly goal:", e);
  }
}

const {
  page,
  pageSize,
  pageCount,
  paginatedItems,
  totalCount,
} = usePanelListPagination(filteredGames);

function releaseSortKey(g: any) {
  const raw = g?.released || g?.releaseDate || "";
  const t = Date.parse(String(raw).slice(0, 10));
  return Number.isNaN(t) ? 0 : t;
}

function applySort(list: any[] = games.value) {
  const mode = sortMode.value;
  let next = [...list];
  if (mode === "finished") {
    next = _.sortBy(next, getFinishedMs).reverse();
  } else if (mode === "added") {
    next = _.sortBy(next, (g) => getGameTimestampMs(g) ?? 0).reverse();
  } else if (mode === "release-new") {
    next = _.sortBy(next, releaseSortKey).reverse();
  } else if (mode === "release-old") {
    next = _.sortBy(next, releaseSortKey);
  } else if (mode === "meta") {
    next = _.sortBy(next, (g) => Number(g?.metacritic) || 0).reverse();
  }
  games.value = next;
}

watch(sortMode, () => {
  applySort();
  page.value = 1;
});

/** Önceki yılların oyunları: boş sayfanın arka planı ve "geçen yıl N oyun" cümlesi */
const older = ref<any[]>([]);
const lastYear = ref(0);

const getGames = async () => {
  if (!_store.user?.uid || !$db) return;

  try {
    isLoading.value = true;
    const gamesSnapshot = await getListDocs(_store.user.uid, "target_2026_games");

    const gamesList = gamesSnapshot.docs.map((doc) => ({
      firestoreId: doc.id,
      ...doc.data(),
    }));

    const thisYear = gamesList.filter((g) => isFinishedThisYear(g));
    applySort(thisYear);
    older.value = gamesList.filter((g) => !isFinishedThisYear(g));
    lastYear.value = gamesList.filter((g) => isFinishedThisYear(g, new Date().getFullYear() - 1)).length;
  } catch (error) {
    if (!isAbortError(error)) console.error("Error getting games:", error);
  } finally {
    setTimeout(() => {
      isLoading.value = false;
    }, 250);
  }
};

/** Oyuncunun kendi sayfası açılır: süre, platform, başarımlar (oyun detayına oradan gidilir) */
const handleRowClick = (item: any) => {
  if (bulkDeleteMode.value) return;
  void navigateTo(`/dashboard/completed/${encodeURIComponent(item.firestoreId)}?liste=yil`);
};

const handleDeleteGame = async (game: any) => {
  if (!_store.user?.uid || !$db || !game.firestoreId) return;

  try {
    await removeListGame(_store.user.uid, "target_2026_games", game.firestoreId);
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
      "target_2026_games",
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
@import "~/assets/css/main.css";

.year-goal-card {
  margin-bottom: 1rem;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid rgba(255, 196, 72, 0.32);
  background:
    radial-gradient(
      120% 90% at 100% 0%,
      rgba(255, 196, 72, 0.14) 0%,
      transparent 55%
    ),
    linear-gradient(145deg, rgba(255, 196, 72, 0.07), color-mix(in srgb, rgba(0, 0, 0, 0.35) var(--dk), #fff) 70%);
}

.year-goal-card__main {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.85rem;
}

.year-goal-card__eyebrow {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
}

.year-goal-card__value {
  font-size: 1.7rem;
  font-weight: 800;
  color: color-mix(in oklab, #ffe08a var(--ck), #765d07);
  line-height: 1.1;
}

.year-goal-card__value span {
  margin-left: 0.15rem;
  font-size: 1.05rem;
  color: rgb(var(--ink) / calc(0.45 + var(--ia)));
  font-weight: 700;
}

.year-goal-card__sub {
  margin-top: 0.35rem;
  font-size: 0.78rem;
  color: rgb(var(--ink) / calc(0.5 + var(--ia)));
}

.year-goal-card__sub strong {
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
}

.year-goal-card__bar {
  margin-top: 0.85rem;
  height: 6px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.year-goal-card__bar-fill {
  display: block;
  height: 100%;
  width: var(--pct, 0%);
  border-radius: inherit;
  background: linear-gradient(90deg, #e6a817, #ffc448);
  transition: width 0.35s ease;
}

.year-goal-dialog {
  background: color-mix(in srgb, #141416 var(--dk), #fff) !important;
  border: 1px solid rgb(var(--ink) / 0.08);
}

.year-goal-dialog__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1.1rem 1.1rem 0.4rem;
}

.year-goal-dialog__eyebrow {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
}

.year-goal-dialog__title {
  font-size: 1.15rem;
  font-weight: 800;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.year-goal-dialog__body {
  padding: 0.5rem 1.1rem 0.25rem;
}

.year-goal-dialog__hint {
  margin: 0 0 0.85rem;
  font-size: 0.82rem;
  color: rgb(var(--ink) / calc(0.5 + var(--ia)));
  line-height: 1.4;
}

.year-goal-dialog__foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
  padding: 0.85rem 1.1rem 1.1rem;
}
</style>
