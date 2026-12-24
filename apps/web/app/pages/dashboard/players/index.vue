<script setup lang="ts">
import Admin_Bulk_Delete_Bar from "~/components/common/Admin_Bulk_Delete_Bar.vue";
import PanelBulkDeleteConfirm from "~/components/panel/PanelBulkDeleteConfirm.vue";
import PanelCountNumber from "~/components/panel/PanelCountNumber.vue";
import PanelListPagination from "~/components/panel/PanelListPagination.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAdminBulkDelete } from "~/composables/admin/useAdminBulkDelete";
import {
  fetchBannedPlayers,
  purgePlayerAccount,
  removeBannedPlayer,
  type BannedPlayerRow,
} from "~/composables/admin/purgePlayerAccount";
import {
  enrichPlayersWithSteamLive,
  fetchOwnerPlayerOverview,
  summarizePlayerRows,
  type PlayerOverviewRow,
} from "~/composables/games/useOwnerPlayerStats";
import { useFitRights } from "~/composables/admin/fitRights";
import { usePanelListPagination } from "~/composables/panel/usePanelListPagination";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { formatDay, formatSeen, isRecentlySeen } from "~/utils/social/formatSeen";
import type { FitAdminRow } from "~/utils/play-fit/playFit";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

useHead({
  title: "Admin Dashboard | npmrungame",
  meta: [{ name: "robots", content: "noindex, nofollow" }],
});

const { $db } = useNuxtApp();
const _store = store();
const router = useRouter();

const loading = ref(true);
/** Yalnızca site sahibine açık bölümler */
const errorMsg = ref("");
const players = ref<PlayerOverviewRow[]>([]);
const bannedPlayers = ref<BannedPlayerRow[]>([]);
const listTab = ref<"active" | "banned">("active");
const search = ref("");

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
} = useAdminBulkDelete((item: PlayerOverviewRow) => item.uid);

const {
  bulkDeleteMode: bannedBulkMode,
  selectedIds: bannedSelectedIds,
  selectedCount: bannedSelectedCount,
  isSelected: isBannedSelected,
  toggleBulkMode: toggleBannedBulkMode,
  exitBulkMode: exitBannedBulkMode,
  toggleSelect: toggleBannedSelect,
  selectAll: selectAllBanned,
  clearSelection: clearBannedSelection,
} = useAdminBulkDelete(
  (item: BannedPlayerRow) => `${item.source}:${item.id}`
);

const bulkConfirmOpen = ref(false);
const isBulkDeleting = ref(false);
const singleConfirmOpen = ref(false);
const singleTarget = ref<PlayerOverviewRow | null>(null);
const isSingleDeleting = ref(false);

const banRemoveConfirmOpen = ref(false);
const banRemoveTarget = ref<BannedPlayerRow | null>(null);
const isRemovingBan = ref(false);
const banBulkConfirmOpen = ref(false);
const isBanBulkDeleting = ref(false);

const editingActive = computed(() =>
  listTab.value === "active" ? bulkDeleteMode.value : bannedBulkMode.value
);

const summary = computed(() => summarizePlayerRows(players.value));

/** Spotlight: kanal sahibi (sen) — tüm oyuncuların toplamı değil */
const ownerRow = computed(
  () => players.value.find((p) => p.isOwner) ?? null
);

const ownerYearCompleted = computed(
  () => ownerRow.value?.counts.target_2026_games ?? 0
);

const ownerYearGoal = computed(
  () => ownerRow.value?.yearlyGameGoal ?? 50
);

const ownerGoalPct = computed(() => {
  const goal = Math.max(1, ownerYearGoal.value);
  return Math.min(
    100,
    Math.round((ownerYearCompleted.value / goal) * 100)
  );
});

const ownerGoalRemaining = computed(() =>
  Math.max(0, ownerYearGoal.value - ownerYearCompleted.value)
);

const deletablePlayers = computed(() =>
  players.value.filter((p) => !p.isOwner)
);

const filtered = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return players.value;
  return players.value.filter(
    (p) =>
      p.username.toLowerCase().includes(q) ||
      p.email.toLowerCase().includes(q) ||
      p.displayName.toLowerCase().includes(q) ||
      p.uid.toLowerCase().includes(q) ||
      (p.steamId && p.steamId.includes(q)) ||
      (p.steamLive?.personaname || "").toLowerCase().includes(q) ||
      (p.steamLive?.gameName || "").toLowerCase().includes(q) ||
      (p.psnOnlineId || "").toLowerCase().includes(q) ||
      (p.xboxGamertag || "").toLowerCase().includes(q)
  );
});

const {
  page: playersPage,
  pageSize: playersPageSize,
  pageCount: playersPageCount,
  paginatedItems: pagedPlayers,
  totalCount: playersTotal,
  resetPage: resetPlayersPage,
} = usePanelListPagination(filtered);

/** "Tümünü seç" yalnızca ekrandaki sayfayı kapsar; görünmeyen oyuncu silinmesin */
const pagedDeletable = computed(() =>
  pagedPlayers.value.filter((p) => !p.isOwner)
);

const filteredBanned = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return bannedPlayers.value;
  return bannedPlayers.value.filter(
    (b) =>
      (b.displayName || "").toLowerCase().includes(q) ||
      (b.username || "").toLowerCase().includes(q) ||
      (b.email || "").toLowerCase().includes(q) ||
      (b.uid || "").toLowerCase().includes(q) ||
      (b.reason || "").toLowerCase().includes(q)
  );
});

const {
  page: bannedPage,
  pageSize: bannedPageSize,
  pageCount: bannedPageCount,
  paginatedItems: pagedBanned,
  totalCount: bannedTotal,
  resetPage: resetBannedPage,
} = usePanelListPagination(filteredBanned);

watch(search, () => {
  resetPlayersPage();
  resetBannedPage();
});

function reasonLabel(reason: string | null) {
  if (reason === "admin_delete") return "Admin sildi";
  if (!reason) return "—";
  return reason;
}

/** "Ne oynasam" analiz hakları: yüklenemezse sütunda "—" görünür, liste etkilenmez */
const { load: loadFitRights } = useFitRights();
const fitRights = ref<Record<string, FitAdminRow>>({});
/** Kalan hakkın toplam hakka oranı (0..1) */
const fitShare = (r: FitAdminRow) => (r.allowance ? r.left / r.allowance : 0);
async function refreshFitRights() {
  if (!isChannelOwner(_store.user?.uid)) return;
  try {
    fitRights.value = await loadFitRights();
  } catch {
    fitRights.value = {};
  }
}
/** Sekmeye dönünce haklar güncellensin */
const onVisible = () => document.visibilityState === "visible" && void refreshFitRights();
onMounted(() => document.addEventListener("visibilitychange", onVisible));
onUnmounted(() => document.removeEventListener("visibilitychange", onVisible));

/** Owner ya da rol yönetiminde "Dashboard" açık rol; sayfadaki owner araçları (sonu olmayan oyunlar, haklar) yine yalnızca owner */
const roleCaps = useRoleCaps();
async function load() {
  if (_store.user?.uid) await roleCaps.load();
  if (!_store.user?.uid || !roleCaps.can("page.players")) {
    await router.replace("/dashboard");
    return;
  }
  if (!$db) return;

  loading.value = true;
  errorMsg.value = "";
  void refreshFitRights();
  try {
    const [base, banned] = await Promise.all([
      fetchOwnerPlayerOverview($db),
      fetchBannedPlayers($db),
    ]);
    players.value = await enrichPlayersWithSteamLive(base);
    bannedPlayers.value = banned;
  } catch (e: any) {
    console.error("players overview:", e);
    errorMsg.value =
      e?.message ||
      "Oyuncu verileri alınamadı. Firestore kurallarını kontrol et.";
  } finally {
    loading.value = false;
  }
}

watch(
  () => _store.user?.uid,
  (uid) => {
    if (uid) load();
  },
  { immediate: true }
);

function roleLabel(role: string) {
  if (role === "senior") return "Üst yönetici";
  if (role === "manager") return "Yönetici";
  return "Kullanıcı";
}

function roleIcon(role: string, isOwner = false) {
  if (isOwner) return "mdi-crown-outline";
  if (role === "senior") return "mdi-shield-star-outline";
  if (role === "manager") return "mdi-shield-account-outline";
  return "mdi-account-outline";
}

/** Bozuk / erişilemeyen Google avatar URL’leri için harf fallback */
const brokenAvatars = ref<Record<string, boolean>>({});

function avatarLetter(p: PlayerOverviewRow) {
  const src = p.displayName || p.username || p.email || "?";
  return src.slice(0, 1).toUpperCase();
}

function playerAvatar(p: PlayerOverviewRow) {
  // Paneldeki gibi: yüklenen / Google avatar önce, Steam yedek
  return p.photoURL || p.steamLive?.avatar || null;
}

type PlatformChip = {
  key: string;
  icon: string;
  label: string;
  title: string;
};

function playerPlatforms(p: PlayerOverviewRow): PlatformChip[] {
  const out: PlatformChip[] = [];
  if (p.steamId) {
    const name = p.steamLive?.personaname || "Steam";
    out.push({
      key: "steam",
      icon: "mdi-steam",
      label: name,
      title: `Steam · ${name}`,
    });
  }
  if (p.psnOnlineId) {
    out.push({
      key: "psn",
      icon: "mdi-sony-playstation",
      label: p.psnOnlineId,
      title: `PlayStation · ${p.psnOnlineId}`,
    });
  }
  if (p.xboxGamertag) {
    out.push({
      key: "xbox",
      icon: "mdi-microsoft-xbox",
      label: p.xboxGamertag,
      title: `Xbox · ${p.xboxGamertag}`,
    });
  }
  if (p.epicLinked) {
    out.push({
      key: "epic",
      icon: EPIC_GAMES_ICON,
      label: "Epic",
      title: "Epic Games",
    });
  }
  if (p.nintendoLinked) {
    out.push({
      key: "nintendo",
      icon: "mdi-nintendo-switch",
      label: "Nintendo",
      title: "Nintendo",
    });
  }
  if (p.youtubeChannelId) {
    out.push({
      key: "youtube",
      icon: "mdi-youtube",
      label: "YouTube",
      title: "YouTube",
    });
  }
  return out;
}

function onAvatarError(uid: string) {
  brokenAvatars.value[uid] = true;
}

function onRowClick(p: PlayerOverviewRow) {
  if (bulkDeleteMode.value) {
    if (!p.isOwner) toggleSelect(p);
    return;
  }
  navigateTo(`/dashboard/players/${p.uid}`);
}

function openSingleDelete(p: PlayerOverviewRow) {
  if (p.isOwner) return;
  singleTarget.value = p;
  singleConfirmOpen.value = true;
}

function toggleEditMode() {
  if (listTab.value === "active") toggleBulkMode();
  else toggleBannedBulkMode();
}

function onBannedRowClick(b: BannedPlayerRow) {
  if (!bannedBulkMode.value) return;
  toggleBannedSelect(b);
}

function openBanRemove(b: BannedPlayerRow) {
  banRemoveTarget.value = b;
  banRemoveConfirmOpen.value = true;
}

async function confirmSingleDelete(alsoBan: boolean) {
  const p = singleTarget.value;
  if (!p || !$db || p.isOwner) return;

  try {
    isSingleDeleting.value = true;
    await purgePlayerAccount($db, {
      uid: p.uid,
      email: p.email,
      username: p.username,
      displayName: p.displayName,
      alsoBan,
    });
    singleConfirmOpen.value = false;
    singleTarget.value = null;
    if (alsoBan) listTab.value = "banned";
    await load();
  } catch (e: any) {
    console.error("player delete:", e);
    errorMsg.value = e?.message || "Oyuncu silinemedi.";
  } finally {
    isSingleDeleting.value = false;
  }
}

async function confirmBanRemove() {
  const b = banRemoveTarget.value;
  if (!b || !$db) return;

  try {
    isRemovingBan.value = true;
    await removeBannedPlayer($db, b);
    banRemoveConfirmOpen.value = false;
    banRemoveTarget.value = null;
    await load();
  } catch (e: any) {
    console.error("ban remove:", e);
    errorMsg.value = e?.message || "Ban kaydı silinemedi.";
  } finally {
    isRemovingBan.value = false;
  }
}

async function confirmBulkDelete(alsoBan: boolean) {
  if (!$db || !selectedIds.value.length) return;

  const targets = deletablePlayers.value.filter((p) =>
    selectedIds.value.includes(p.uid)
  );
  if (!targets.length) return;

  try {
    isBulkDeleting.value = true;
    for (const p of targets) {
      await purgePlayerAccount($db, {
        uid: p.uid,
        email: p.email,
        username: p.username,
        displayName: p.displayName,
        alsoBan,
      });
    }
    if (alsoBan) listTab.value = "banned";
    bulkConfirmOpen.value = false;
    exitBulkMode();
    await load();
  } catch (e: any) {
    console.error("bulk player delete:", e);
    errorMsg.value = e?.message || "Seçili oyuncular silinemedi.";
  } finally {
    isBulkDeleting.value = false;
  }
}

async function confirmBanBulkDelete() {
  if (!$db || !bannedSelectedIds.value.length) return;

  const targets = filteredBanned.value.filter((b) =>
    isBannedSelected(b)
  );
  if (!targets.length) return;

  try {
    isBanBulkDeleting.value = true;
    for (const b of targets) {
      await removeBannedPlayer($db, b);
    }
    banBulkConfirmOpen.value = false;
    exitBannedBulkMode();
    await load();
  } catch (e: any) {
    console.error("bulk ban remove:", e);
    errorMsg.value = e?.message || "Seçili ban kayıtları silinemedi.";
  } finally {
    isBanBulkDeleting.value = false;
  }
}
</script>

<template>
  <div class="owner-players">
    <header class="owner-players__head">
      <div>
        <p class="owner-players__eyebrow">Kanal sahibi · admin</p>
        <PanelPageTitle text="Dashboard" />
        <p class="owner-players__lead">
          Platform özeti, aktif oyuncular ve banlı / silinen hesaplar.
          Owner hesabı silinemez.
        </p>
      </div>
      <div class="owner-players__head-actions">
        <button
          type="button"
          class="owner-players__edit"
          :class="{ 'owner-players__edit--active': editingActive }"
          :disabled="
            listTab === 'active'
              ? !deletablePlayers.length && !bulkDeleteMode
              : !bannedPlayers.length && !bannedBulkMode
          "
          @click="toggleEditMode"
        >
          <v-icon
            :icon="
              editingActive
                ? 'mdi-close'
                : 'mdi-checkbox-multiple-marked-outline'
            "
            size="18"
          />
          {{ editingActive ? "Bitir" : "Çoklu sil" }}
        </button>
        <button
          type="button"
          class="owner-players__refresh"
          :disabled="loading"
          @click="load"
        >
          <v-icon
            :icon="loading ? 'mdi-loading' : 'mdi-refresh'"
            size="18"
            :class="{ 'owner-players__spin': loading }"
          />
          Yenile
        </button>
      </div>
    </header>

    <!-- İlk yükleme: rakamlar gelene kadar iskelet; gelince sayarak açılır -->
    <section v-if="loading && !players.length" class="owner-players__stats" aria-busy="true" aria-label="Yükleniyor">
      <div class="op-skel op-skel--year"><span /><span /><span /></div>
      <div class="op-skel-row op-skel-row--3">
        <div v-for="n in 3" :key="n" class="op-skel"><span /><span /><span /></div>
      </div>
      <div class="op-skel-row op-skel-row--2">
        <div v-for="n in 2" :key="n" class="op-skel"><span /><span /><span /></div>
      </div>
    </section>
    <section v-else class="owner-players__stats" aria-label="Platform özeti">
      <!-- Spotlight: bu yıl -->
      <article class="op-stat op-stat--year">
        <div class="op-stat__glow" aria-hidden="true" />
        <div class="op-stat__year-top">
          <span class="op-stat__badge">
            <v-icon icon="mdi-calendar-star" size="14" />
            {{ new Date().getFullYear() }}
          </span>
          <span class="op-stat__hint">En önemli metrik</span>
        </div>
        <div class="op-stat__year-main">
          <div class="op-stat__year-copy">
            <p class="op-stat__label">Bu yıl bitirdiğin oyunlar</p>
            <p class="op-stat__value op-stat__value--xl">
              <PanelCountNumber :value="ownerYearCompleted" :compact="false" />
              <span class="op-stat__goal-slash">/ {{ ownerYearGoal }}</span>
            </p>
            <p class="op-stat__sub">
              <template v-if="ownerGoalRemaining > 0">
                Hedefe <strong><PanelCountNumber :value="ownerGoalRemaining" :compact="false" /></strong> oyun kaldı ·
                %{{ ownerGoalPct }}
              </template>
              <template v-else>
                Yıllık hedef tamam · %{{ ownerGoalPct }}
              </template>
            </p>
          </div>
          <div class="op-stat__year-icon" aria-hidden="true">
            <v-icon icon="mdi-trophy-variant" size="36" />
          </div>
        </div>
        <div
          class="op-stat__bar"
          role="presentation"
          :style="{ '--pct': `${ownerGoalPct}%` }"
        >
          <span class="op-stat__bar-fill" />
        </div>
      </article>

      <div class="op-insight-grid">
        <article class="op-insight op-insight--community">
          <div class="op-insight__top">
            <span class="op-insight__chip">
              <v-icon icon="mdi-account-group" size="14" />
              Topluluk
            </span>
            <span v-if="summary.managerCount" class="op-insight__live">
              {{ summary.managerCount }} yönetici
            </span>
          </div>
          <strong class="op-insight__value"><PanelCountNumber :value="summary.playerCount" :compact="false" /></strong>
          <p class="op-insight__label">Kayıtlı oyuncu</p>
          <p class="op-insight__hint">
            Banlı / silinen
            <strong><PanelCountNumber :value="bannedPlayers.length" :compact="false" /></strong>
          </p>
        </article>

        <article class="op-insight op-insight--platforms">
          <div class="op-insight__top">
            <span class="op-insight__chip">
              <v-icon icon="mdi-gamepad-variant" size="14" />
              Platformlar
            </span>
            <span
              v-if="summary.steamLiveNow"
              class="op-insight__live op-insight__live--on"
            >
              <i />
              {{ summary.steamLiveNow }} Steam canlı
            </span>
          </div>
          <strong class="op-insight__value"
            ><PanelCountNumber :value="summary.anyPlatformLinkedCount" :compact="false" /><small>/<PanelCountNumber :value="summary.playerCount" :compact="false" /></small></strong
          >
          <p class="op-insight__label">En az bir platform bağlı</p>
          <div
            class="op-insight__meter"
            role="presentation"
            :style="{ '--pct': `${summary.platformPct}%` }"
          >
            <span />
          </div>
          <ul class="op-insight__plats" aria-label="Platform dağılımı">
            <li title="Steam">
              <v-icon icon="mdi-steam" size="13" />
              <PanelCountNumber :value="summary.steamLinkedCount" :compact="false" />
            </li>
            <li title="PlayStation">
              <v-icon icon="mdi-sony-playstation" size="13" />
              <PanelCountNumber :value="summary.psnLinkedCount" :compact="false" />
            </li>
            <li title="Xbox">
              <v-icon icon="mdi-microsoft-xbox" size="13" />
              <PanelCountNumber :value="summary.xboxLinkedCount" :compact="false" />
            </li>
            <li title="Epic">
              <v-icon :icon="EPIC_GAMES_ICON" size="13" />
              <PanelCountNumber :value="summary.epicLinkedCount" :compact="false" />
            </li>
            <li title="Nintendo">
              <v-icon icon="mdi-nintendo-switch" size="13" />
              <PanelCountNumber :value="summary.nintendoLinkedCount" :compact="false" />
            </li>
            <li v-if="summary.youtubeLinkedCount" title="YouTube">
              <v-icon icon="mdi-youtube" size="13" />
              <PanelCountNumber :value="summary.youtubeLinkedCount" :compact="false" />
            </li>
          </ul>
        </article>

        <article class="op-insight op-insight--play">
          <div class="op-insight__top">
            <span class="op-insight__chip">
              <v-icon icon="mdi-gamepad" size="14" />
              Oynuyor
            </span>
          </div>
          <strong class="op-insight__value"><PanelCountNumber :value="summary.totals.current_games" :compact="false" /></strong>
          <p class="op-insight__label">Aktif listedeki oyun</p>
          <p class="op-insight__hint">
            Ort. liste / oyuncu
            <strong><PanelCountNumber :value="summary.avgGames" :compact="false" /></strong>
          </p>
        </article>

        <article class="op-insight op-insight--yearlist">
          <div class="op-insight__top">
            <span class="op-insight__chip">
              <v-icon icon="mdi-flag-checkered" size="14" />
              Bu yıl
            </span>
          </div>
          <strong class="op-insight__value"><PanelCountNumber :value="summary.totals.target_2026_games" :compact="false" /></strong>
          <p class="op-insight__label">Toplulukta bu yıl biten</p>
          <p class="op-insight__hint">
            Tüm zamanlar bitirilen
            <strong><PanelCountNumber :value="summary.totals.completed_games" :compact="false" /></strong>
          </p>
        </article>

        <article class="op-insight op-insight--radar">
          <div class="op-insight__top">
            <span class="op-insight__chip">
              <v-icon icon="mdi-radar" size="14" />
              Radar
            </span>
          </div>
          <strong class="op-insight__value"><PanelCountNumber :value="summary.totals.upcoming_games" :compact="false" /></strong>
          <p class="op-insight__label">İzlenen / merak edilen</p>
          <p class="op-insight__hint">
            Kütüphane toplamı
            <strong><PanelCountNumber :value="summary.libraryTotal" :compact="false" /></strong>
          </p>
        </article>
      </div>
    </section>

    <div class="owner-players__tabs" role="tablist">
      <button
        type="button"
        class="owner-players__tab"
        :class="{ 'owner-players__tab--active': listTab === 'active' }"
        role="tab"
        :aria-selected="listTab === 'active'"
        @click="
          listTab = 'active';
          exitBannedBulkMode();
        "
      >
        Aktif oyuncular
        <span class="owner-players__tab-count">{{ players.length }}</span>
      </button>
      <button
        type="button"
        class="owner-players__tab"
        :class="{ 'owner-players__tab--active': listTab === 'banned' }"
        role="tab"
        :aria-selected="listTab === 'banned'"
        @click="
          listTab = 'banned';
          exitBulkMode();
        "
      >
        Banlı / silinen
        <span class="owner-players__tab-count">{{ bannedPlayers.length }}</span>
      </button>
    </div>

    <div class="owner-players__toolbar">
      <v-text-field
        v-model="search"
        prepend-inner-icon="mdi-magnify"
        :placeholder="
          listTab === 'banned'
            ? 'Banlı oyuncu, email veya uid ara…'
            : 'Oyuncu, email veya uid ara…'
        "
        variant="solo-filled"
        flat
        hide-details
        clearable
        density="comfortable"
        rounded="lg"
        class="owner-players__search"
      />
    </div>

    <Admin_Bulk_Delete_Bar
      v-if="listTab === 'active'"
      :active="bulkDeleteMode"
      :selected-count="selectedCount"
      :total-count="pagedDeletable.length"
      entity-label="oyuncu"
      @select-all="selectAll(pagedDeletable)"
      @clear="clearSelection"
      @delete="bulkConfirmOpen = true"
      @cancel="exitBulkMode"
    />

    <Admin_Bulk_Delete_Bar
      v-else
      :active="bannedBulkMode"
      :selected-count="bannedSelectedCount"
      :total-count="pagedBanned.length"
      entity-label="ban kaydı"
      @select-all="selectAllBanned(pagedBanned)"
      @clear="clearBannedSelection"
      @delete="banBulkConfirmOpen = true"
      @cancel="exitBannedBulkMode"
    />

    <p v-if="errorMsg" class="owner-players__error">{{ errorMsg }}</p>

    <div v-if="loading" class="owner-players__loading">
      <v-progress-circular indeterminate color="success" size="36" width="3" />
      <span>Dashboard yükleniyor…</span>
    </div>

    <template v-else-if="listTab === 'active'">
      <div v-if="!filtered.length" class="owner-players__empty">
        Henüz oyuncu yok veya arama sonucu boş.
      </div>

      <div v-else class="owner-players__table-wrap">
        <table class="owner-players__table">
          <thead>
            <tr>
              <th v-if="bulkDeleteMode" class="owner-players__th-check" />
              <th>Oyuncu</th>
              <th>Rol</th>
              <th>Platformlar</th>
              <th>Toplam</th>
              <th>Jeton</th>
              <th>Son giriş</th>
              <th class="owner-players__th-actions">İşlem</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="p in pagedPlayers"
              :key="p.uid"
              :class="{
                'owner-players__row--selected':
                  bulkDeleteMode && isSelected(p),
                'owner-players__row--selectable':
                  bulkDeleteMode ? !p.isOwner : true,
                'owner-players__row--clickable': !bulkDeleteMode,
              }"
              @click="onRowClick(p)"
            >
              <td v-if="bulkDeleteMode" class="owner-players__td-check">
                <v-icon
                  v-if="!p.isOwner"
                  :icon="
                    isSelected(p)
                      ? 'mdi-checkbox-marked'
                      : 'mdi-checkbox-blank-outline'
                  "
                  :color="isSelected(p) ? 'success' : 'grey-lighten-1'"
                  size="22"
                />
              </td>
              <td>
                <div class="owner-players__user">
                  <img
                    v-if="playerAvatar(p) && !brokenAvatars[p.uid]"
                    :src="playerAvatar(p)!"
                    alt=""
                    class="owner-players__avatar"
                    referrerpolicy="no-referrer"
                    @error="onAvatarError(p.uid)"
                  />
                  <span
                    v-else
                    class="owner-players__avatar owner-players__avatar--fallback"
                  >
                    {{ avatarLetter(p) }}
                  </span>
                  <div class="owner-players__user-meta">
                    <strong>
                      {{ p.displayName || p.username }}
                      <span v-if="p.isOwner" class="owner-players__badge">owner</span>
                      <span
                        v-else-if="p.role === 'senior'"
                        class="owner-players__badge owner-players__badge--mgr"
                      >
                        üst yönetici
                      </span>
                      <span
                        v-else-if="p.role === 'manager'"
                        class="owner-players__badge owner-players__badge--mgr"
                      >
                        yönetici
                      </span>
                    </strong>
                    <small>{{ p.email || p.uid }}</small>
                  </div>
                </div>
              </td>
              <td class="owner-players__td-role">
                <span
                  class="owner-players__role-pill"
                  :data-role="p.isOwner ? 'owner' : p.role"
                >
                  <v-icon
                    :icon="roleIcon(p.role, p.isOwner)"
                    size="14"
                  />
                  {{ p.isOwner ? "Owner" : roleLabel(p.role) }}
                </span>
              </td>
              <td>
                <template
                  v-for="plats in [playerPlatforms(p)]"
                  :key="`plats-${p.uid}`"
                >
                  <div
                    v-if="plats.length === 1 && plats[0].key === 'steam'"
                    class="owner-players__steam"
                  >
                    <span class="owner-players__steam-badge">
                      <v-icon icon="mdi-steam" size="14" />
                      {{ plats[0].label }}
                    </span>
                    <small
                      v-if="p.steamLive?.gameName"
                      class="owner-players__steam-game"
                    >
                      Şu an: {{ p.steamLive.gameName }}
                    </small>
                    <small
                      v-else-if="p.steamLive?.privateOrUnavailable"
                      class="owner-players__steam-muted"
                    >
                      Profil gizli / yok
                    </small>
                    <small v-else class="owner-players__steam-muted">
                      Oyunda değil
                    </small>
                  </div>
                  <div
                    v-else-if="plats.length === 1"
                    class="owner-players__steam"
                  >
                    <span
                      class="owner-players__steam-badge"
                      :title="plats[0].title"
                    >
                      <v-icon :icon="plats[0].icon" size="14" />
                      {{ plats[0].label }}
                    </span>
                  </div>
                  <div
                    v-else-if="plats.length > 1"
                    class="owner-players__plats"
                    :title="plats.map((x) => x.title).join(' · ')"
                  >
                    <span
                      v-for="plat in plats"
                      :key="plat.key"
                      class="owner-players__plat-ico"
                      :title="plat.title"
                    >
                      <v-icon :icon="plat.icon" size="16" />
                    </span>
                  </div>
                  <span v-else class="owner-players__steam-muted">—</span>
                </template>
              </td>
              <td>
                <strong class="owner-players__total">{{ p.totalGames }}</strong>
              </td>
              <td>
                <span
                  v-if="fitRights[p.uid]"
                  class="owner-players__fit"
                  :data-tone="!fitRights[p.uid]!.left ? 'empty' : fitShare(fitRights[p.uid]!) <= 0.5 ? 'low' : 'ok'"
                  :title="`${fitRights[p.uid]!.used} analiz yaptı, ${fitRights[p.uid]!.bonus} ek jeton verildi`"
                >
                  <span v-if="fitRights[p.uid]!.unlimited"><b>∞</b> {{ tt("Sınırsız") }}</span>
                  <span v-else><b>{{ fitRights[p.uid]!.left }}</b> / {{ fitRights[p.uid]!.allowance }}</span>
                  <i aria-hidden="true"><u :style="{ transform: `scaleX(${fitRights[p.uid]!.unlimited ? 1 : fitShare(fitRights[p.uid]!)})` }" /></i>
                </span>
                <span v-else class="owner-players__steam-muted">—</span>
              </td>
              <td>
                <span
                  class="owner-players__date-chip owner-players__date-chip--login"
                  :data-fresh="isRecentlySeen(p.lastActiveAtMs)"
                  :title="p.lastActiveAtMs ? new Date(p.lastActiveAtMs).toLocaleString('tr-TR') : ''"
                >
                  <v-icon icon="mdi-login-variant" size="14" />
                  {{ formatSeen(p.lastActiveAtMs) }}
                </span>
              </td>
              <td class="owner-players__td-actions" @click.stop>
                <div class="owner-players__actions">
                  <button
                    type="button"
                    class="owner-players__view"
                    title="Detaylı incele"
                    :disabled="bulkDeleteMode"
                    @click="navigateTo(`/dashboard/players/${p.uid}`)"
                  >
                    <v-icon icon="mdi-magnify-scan" size="18" />
                  </button>
                  <button
                    v-if="!p.isOwner"
                    type="button"
                    class="owner-players__delete"
                    title="Sistemden sil"
                    :disabled="bulkDeleteMode"
                    @click="openSingleDelete(p)"
                  >
                    <v-icon icon="mdi-delete-outline" size="18" />
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PanelListPagination
        v-model="playersPage"
        v-model:page-size="playersPageSize"
        :page-count="playersPageCount"
        :total-count="playersTotal"
        unit="oyuncu"
      />
    </template>

    <template v-else>
      <div v-if="!filteredBanned.length" class="owner-players__empty">
        Banlı veya silinen oyuncu kaydı yok
        <small v-if="search.trim()" class="d-block mt-1">Arama sonucu boş.</small>
      </div>

      <div v-else class="owner-players__table-wrap">
        <table class="owner-players__table">
          <thead>
            <tr>
              <th v-if="bannedBulkMode" class="owner-players__th-check" />
              <th>Oyuncu</th>
              <th>Email</th>
              <th>UID</th>
              <th>Sebep</th>
              <th>Ban / silinme</th>
              <th class="owner-players__th-actions">İşlem</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="b in pagedBanned"
              :key="`${b.source}-${b.id}`"
              :class="{
                'owner-players__row--selected':
                  bannedBulkMode && isBannedSelected(b),
                'owner-players__row--selectable': bannedBulkMode,
              }"
              @click="onBannedRowClick(b)"
            >
              <td v-if="bannedBulkMode" class="owner-players__td-check">
                <v-icon
                  :icon="
                    isBannedSelected(b)
                      ? 'mdi-checkbox-marked'
                      : 'mdi-checkbox-blank-outline'
                  "
                  :color="isBannedSelected(b) ? 'success' : 'grey-lighten-1'"
                  size="22"
                />
              </td>
              <td>
                <div class="owner-players__user-meta">
                  <strong>
                    {{ b.displayName || b.username || "—" }}
                    <span class="owner-players__badge owner-players__badge--banned">
                      ban
                    </span>
                  </strong>
                  <small v-if="b.username && b.displayName !== b.username">
                    @{{ b.username }}
                  </small>
                </div>
              </td>
              <td>{{ b.email || "—" }}</td>
              <td>
                <code class="owner-players__uid">{{ b.uid || "—" }}</code>
              </td>
              <td>{{ reasonLabel(b.reason) }}</td>
              <td>{{ formatDay(b.bannedAtMs) }}</td>
              <td class="owner-players__td-actions" @click.stop>
                <button
                  type="button"
                  class="owner-players__delete"
                  title="Ban kaydını sil"
                  :disabled="bannedBulkMode"
                  @click="openBanRemove(b)"
                >
                  <v-icon icon="mdi-delete-outline" size="18" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <PanelListPagination
        v-model="bannedPage"
        v-model:page-size="bannedPageSize"
        :page-count="bannedPageCount"
        :total-count="bannedTotal"
        unit="kayıt"
      />
    </template>

    <v-dialog
      v-model="bulkConfirmOpen"
      :max-width="480"
      scrim="rgba(0,0,0,0.85)"
    >
      <div class="owner-players__confirm d-flex flex-column ga-3 pa-5">
        <div class="d-flex align-center ga-3">
          <span class="owner-players__confirm-icon">
            <v-icon icon="mdi-account-multiple-remove-outline" size="22" />
          </span>
          <div>
            <h3 class="owner-players__confirm-title mb-0">
              {{ selectedCount }} oyuncu nasıl silinsin?
            </h3>
            <p class="owner-players__confirm-sub mb-0">
              Profiller, listeler ve Top 9 kalıcı kaldırılır.
            </p>
          </div>
        </div>

        <ul class="owner-players__confirm-opts mb-0">
          <li>
            <strong>Banla ve sil</strong> — tekrar kayıt / giriş engellenir
          </li>
          <li>
            <strong>Sadece sil</strong> — veriler gider; aynı hesapla yeniden
            gelebilir
          </li>
        </ul>

        <div class="owner-players__confirm-actions">
          <v-btn
            variant="text"
            color="grey-lighten-1"
            class="text-capitalize"
            :disabled="isBulkDeleting"
            text="Vazgeç"
            @click="bulkConfirmOpen = false"
          />
          <v-btn
            color="warning"
            variant="tonal"
            class="text-capitalize"
            prepend-icon="mdi-delete-outline"
            :loading="isBulkDeleting"
            :disabled="isBulkDeleting"
            :text="`Sadece sil (${selectedCount})`"
            @click="confirmBulkDelete(false)"
          />
          <v-btn
            color="error"
            variant="flat"
            class="text-capitalize"
            prepend-icon="mdi-gavel"
            :loading="isBulkDeleting"
            :disabled="isBulkDeleting"
            :text="`Banla ve sil (${selectedCount})`"
            @click="confirmBulkDelete(true)"
          />
        </div>
      </div>
    </v-dialog>

    <PanelBulkDeleteConfirm
      v-model="banBulkConfirmOpen"
      :count="bannedSelectedCount"
      :loading="isBanBulkDeleting"
      entity-label="ban kaydı"
      @confirm="confirmBanBulkDelete"
    />

    <v-dialog
      v-model="singleConfirmOpen"
      :max-width="480"
      scrim="rgba(0,0,0,0.85)"
    >
      <div class="owner-players__confirm d-flex flex-column ga-3 pa-5">
        <div class="d-flex align-center ga-3">
          <span class="owner-players__confirm-icon">
            <v-icon icon="mdi-account-remove-outline" size="22" />
          </span>
          <div>
            <h3 class="owner-players__confirm-title mb-0">
              Oyuncu nasıl silinsin?
            </h3>
            <p class="owner-players__confirm-sub mb-0">
              <strong>{{
                singleTarget?.displayName || singleTarget?.username
              }}</strong>
              ({{ singleTarget?.email || singleTarget?.uid }}) — profili,
              listeleri ve Top 9’u silinir.
            </p>
          </div>
        </div>

        <ul class="owner-players__confirm-opts mb-0">
          <li>
            <strong>Banla ve sil</strong> — tekrar kayıt / giriş engellenir
          </li>
          <li>
            <strong>Sadece sil</strong> — veriler gider; aynı hesapla yeniden
            gelebilir
          </li>
        </ul>

        <div class="owner-players__confirm-actions">
          <v-btn
            variant="text"
            color="grey-lighten-1"
            class="text-capitalize"
            :disabled="isSingleDeleting"
            text="Vazgeç"
            @click="singleConfirmOpen = false"
          />
          <v-btn
            color="warning"
            variant="tonal"
            class="text-capitalize"
            prepend-icon="mdi-delete-outline"
            :loading="isSingleDeleting"
            :disabled="isSingleDeleting"
            text="Sadece sil"
            @click="confirmSingleDelete(false)"
          />
          <v-btn
            color="error"
            variant="flat"
            class="text-capitalize"
            prepend-icon="mdi-gavel"
            :loading="isSingleDeleting"
            :disabled="isSingleDeleting"
            text="Banla ve sil"
            @click="confirmSingleDelete(true)"
          />
        </div>
      </div>
    </v-dialog>

    <v-dialog
      v-model="banRemoveConfirmOpen"
      :max-width="460"
      scrim="rgba(0,0,0,0.85)"
    >
      <div class="owner-players__confirm d-flex flex-column ga-3 pa-5">
        <div class="d-flex align-center ga-3">
          <span class="owner-players__confirm-icon">
            <v-icon icon="mdi-shield-off-outline" size="22" />
          </span>
          <div>
            <h3 class="owner-players__confirm-title mb-0">
              Ban kaydı silinsin mi?
            </h3>
            <p class="owner-players__confirm-sub mb-0">
              <strong>{{
                banRemoveTarget?.displayName ||
                banRemoveTarget?.username ||
                banRemoveTarget?.email ||
                banRemoveTarget?.uid
              }}</strong>
              — `banned_users` / `banned_emails` kaydı kalkar; tekrar kayıt /
              giriş mümkün olur.
            </p>
          </div>
        </div>
        <div class="d-flex justify-end ga-2 mt-2">
          <v-btn
            variant="text"
            color="grey-lighten-1"
            class="text-capitalize"
            :disabled="isRemovingBan"
            text="Vazgeç"
            @click="banRemoveConfirmOpen = false"
          />
          <v-btn
            color="error"
            variant="flat"
            class="text-capitalize"
            prepend-icon="mdi-delete-outline"
            :loading="isRemovingBan"
            text="Banı sil"
            @click="confirmBanRemove"
          />
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<style scoped>
.owner-players {
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
}

.owner-players__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
}

.owner-players__head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.owner-players__eyebrow {
  margin: 0 0 0.35rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--panel-accent, #69f0ae);
}

.owner-players__lead {
  margin: 0.45rem 0 0;
  max-width: 36rem;
  font-size: 0.86rem;
  line-height: 1.5;
  color: var(--panel-muted, #94a3b8);
}

.owner-players__edit,
.owner-players__refresh {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.4rem;
  padding: 0.45rem 0.95rem;
  border-radius: 0.75rem;
  border: 1px solid var(--panel-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

.owner-players__edit:hover:not(:disabled) {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.owner-players__edit--active {
  border-color: rgba(239, 83, 80, 0.55);
  background: rgba(239, 83, 80, 0.12);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.owner-players__edit:disabled,
.owner-players__refresh:disabled {
  opacity: 0.6;
  cursor: wait;
}

.owner-players__edit:disabled {
  cursor: not-allowed;
}

.owner-players__spin {
  animation: owner-spin 0.8s linear infinite;
}

@keyframes owner-spin {
  to {
    transform: rotate(360deg);
  }
}

.owner-players__stats {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1.15rem;
}

.op-skel-row {
  display: grid;
  gap: 0.75rem;
}

.op-skel-row--3 {
  grid-template-columns: repeat(3, 1fr);
}

.op-skel-row--2 {
  grid-template-columns: repeat(2, 1fr);
}

.op-skel {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  min-height: 10.5rem;
  padding: 1.1rem 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: var(--panel-card, #0c1220);
}

.op-skel--year {
  min-height: 12.5rem;
}

.op-skel span {
  display: block;
  border-radius: 0.5rem;
  background: linear-gradient(90deg, rgb(var(--ink) / 0.06), rgb(var(--ink) / 0.13), rgb(var(--ink) / 0.06));
  background-size: 200% 100%;
  animation: op-skel 1.3s ease-in-out infinite;
}

.op-skel span:nth-child(1) {
  width: 6.5rem;
  height: 1.4rem;
  border-radius: 999px;
}

.op-skel span:nth-child(2) {
  width: 5rem;
  height: 2.6rem;
}

.op-skel span:nth-child(3) {
  width: 55%;
  height: 0.85rem;
}

.op-skel--year span:nth-child(2) {
  width: 9rem;
  height: 3.4rem;
}

@keyframes op-skel {
  from {
    background-position: 100% 0;
  }
  to {
    background-position: -100% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .op-skel span {
    animation: none;
  }
}

@media (max-width: 900px) {
  .op-skel-row--3,
  .op-skel-row--2 {
    grid-template-columns: 1fr;
  }
}

.op-stat {
  position: relative;
  overflow: hidden;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: var(--panel-card, #0c1220);
}

.op-stat--year {
  padding: 1.15rem 1.25rem 1.05rem;
  border-color: rgba(255, 196, 72, 0.35);
  background:
    radial-gradient(
      120% 90% at 100% 0%,
      rgba(255, 196, 72, 0.16) 0%,
      transparent 55%
    ),
    linear-gradient(145deg, rgba(255, 196, 72, 0.08), color-mix(in srgb, #0a0f18 var(--dk), #fff) 62%);
}

.op-stat__glow {
  position: absolute;
  inset: auto -20% -40% 40%;
  height: 70%;
  background: radial-gradient(
    closest-side,
    rgba(255, 196, 72, 0.18),
    transparent 70%
  );
  pointer-events: none;
}

.op-stat__year-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}

.op-stat__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  background: rgba(255, 196, 72, 0.14);
  border: 1px solid rgba(255, 196, 72, 0.4);
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
}

.op-stat__hint {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, rgba(255, 196, 72, 0.65) var(--tk), rgb(11 18 32 / 0.85));
}

.op-stat__year-main {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
}

.op-stat__year-copy {
  min-width: 0;
}

.op-stat__label {
  margin: 0;
  display: block;
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: rgb(var(--ink) / calc(0.55 + var(--ia)));
}

.op-stat__value {
  display: block;
  margin-top: 0.2rem;
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1.05;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.op-stat__value--xl {
  margin-top: 0.35rem;
  font-size: clamp(2.4rem, 5vw, 3.25rem);
  letter-spacing: -0.03em;
  color: color-mix(in oklab, #ffe08a var(--ck), #765d07);
  text-shadow: 0 0 28px rgba(255, 196, 72, 0.25);
}

.op-stat__goal-slash {
  margin-left: 0.2rem;
  font-size: 0.42em;
  font-weight: 700;
  letter-spacing: 0;
  color: rgb(var(--ink) / calc(0.4 + var(--ia)));
  text-shadow: none;
  vertical-align: baseline;
}

.op-stat__sub {
  margin: 0.45rem 0 0;
  font-size: 0.78rem;
  line-height: 1.4;
  color: rgb(var(--ink) / calc(0.48 + var(--ia)));
}

.op-stat__sub strong {
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
  font-weight: 800;
}

.op-stat__year-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 1rem;
  background: rgba(255, 196, 72, 0.12);
  border: 1px solid rgba(255, 196, 72, 0.35);
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
  flex-shrink: 0;
}

.op-stat__bar {
  margin-top: 1rem;
  height: 6px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.op-stat__bar-fill {
  display: block;
  height: 100%;
  width: var(--pct, 0%);
  border-radius: inherit;
  background: linear-gradient(90deg, #e6a817, #ffc448);
  box-shadow: 0 0 12px rgba(255, 196, 72, 0.45);
  transition: width 0.4s ease;
}

.op-insight-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.7rem;
}

@media (min-width: 720px) {
  .op-insight-grid {
    grid-template-columns: 1fr 1fr;
  }
}

@media (min-width: 1100px) {
  /* 5 kart: üstte 3, altta 2 (boşluk kalmasın) */
  .op-insight-grid {
    grid-template-columns: repeat(6, 1fr);
  }
  .op-insight {
    grid-column: span 2;
  }
  .op-insight:nth-child(n + 4) {
    grid-column: span 3;
  }
}

.op-insight {
  position: relative;
  overflow: hidden;
  min-height: 9.5rem;
  padding: 1rem 1.05rem 0.95rem;
  border-radius: 1.05rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: var(--panel-card, #0c1220);
}

.op-insight--community {
  border-color: color-mix(in srgb, color-mix(in srgb, #69f0ae var(--gk), var(--gb)) 28%, transparent);
  background:
    radial-gradient(
      110% 90% at 100% 0%,
      color-mix(in srgb, color-mix(in srgb, #69f0ae var(--gk), var(--gb)) 14%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.op-insight--platforms {
  border-color: color-mix(in srgb, #a78bfa 32%, transparent);
  background:
    radial-gradient(
      110% 90% at 100% 0%,
      color-mix(in srgb, #a78bfa 14%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.op-insight--play {
  border-color: color-mix(in srgb, #fb923c 30%, transparent);
  background:
    radial-gradient(
      110% 90% at 100% 0%,
      color-mix(in srgb, #fb923c 14%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.op-insight--yearlist {
  border-color: color-mix(in srgb, #f472b6 30%, transparent);
  background:
    radial-gradient(
      110% 90% at 100% 0%,
      color-mix(in srgb, #f472b6 14%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.op-insight--radar {
  border-color: color-mix(in srgb, #26c6da 30%, transparent);
  background:
    radial-gradient(
      110% 90% at 100% 0%,
      color-mix(in srgb, #26c6da 14%, transparent),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}

.op-insight__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  margin-bottom: 0.7rem;
}

.op-insight__chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--shade) / calc(0.22 * var(--sh)));
  color: color-mix(in oklab, rgba(232, 238, 247, 0.72) var(--tn), rgb(11 18 32 / 0.92));
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.op-insight--community .op-insight__chip {
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  border-color: color-mix(in srgb, color-mix(in srgb, #69f0ae var(--gk), var(--gb)) 35%, transparent);
  background: color-mix(in srgb, color-mix(in srgb, #69f0ae var(--gk), var(--gb)) 10%, transparent);
}

.op-insight--platforms .op-insight__chip {
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  border-color: color-mix(in srgb, #a78bfa 35%, transparent);
  background: color-mix(in srgb, #a78bfa 10%, transparent);
}

.op-insight--play .op-insight__chip {
  color: color-mix(in oklab, #fdba74 var(--ck), #895200);
  border-color: color-mix(in srgb, #fb923c 35%, transparent);
  background: color-mix(in srgb, #fb923c 10%, transparent);
}

.op-insight--yearlist .op-insight__chip {
  color: color-mix(in oklab, #f9a8d4 var(--ck), #913e6f);
  border-color: color-mix(in srgb, #f472b6 35%, transparent);
  background: color-mix(in srgb, #f472b6 10%, transparent);
}

.op-insight--radar .op-insight__chip {
  color: color-mix(in oklab, #67e8f9 var(--ck), #066d78);
  border-color: color-mix(in srgb, #26c6da 35%, transparent);
  background: color-mix(in srgb, #26c6da 10%, transparent);
}

.op-insight__live {
  font-size: 0.7rem;
  font-weight: 750;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.55) var(--tn), rgb(11 18 32 / 0.75));
}

.op-insight__live--on {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
}

.op-insight__live--on i {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 999px;
  background: #69f0ae;
  box-shadow: 0 0 0 0 rgba(105, 240, 174, 0.55);
  animation: op-live-pulse 1.6s ease infinite;
}

@keyframes op-live-pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(105, 240, 174, 0.55);
  }
  70% {
    box-shadow: 0 0 0 8px rgba(105, 240, 174, 0);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(105, 240, 174, 0);
  }
}

.op-insight__value {
  display: block;
  font-size: clamp(1.85rem, 3.5vw, 2.35rem);
  font-weight: 900;
  letter-spacing: -0.03em;
  line-height: 1;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.op-insight__value small {
  margin-left: 0.15rem;
  font-size: 0.45em;
  font-weight: 750;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.42) var(--tn), rgb(11 18 32 / 0.62));
  letter-spacing: 0;
}

.op-insight__value--soft {
  color: color-mix(in oklab, rgba(232, 238, 247, 0.82) var(--tn), rgb(11 18 32 / 1));
}

.op-insight__label {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  font-weight: 750;
  color: color-mix(in oklab, rgba(232, 238, 247, 0.58) var(--tn), rgb(11 18 32 / 0.78));
}

.op-insight__hint {
  margin: 0.55rem 0 0;
  font-size: 0.74rem;
  line-height: 1.4;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.9) var(--tk), rgb(11 18 32 / 1));
}

.op-insight__hint strong {
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-weight: 800;
}

.op-insight__meter {
  margin-top: 0.65rem;
  height: 5px;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}

.op-insight__meter span {
  display: block;
  height: 100%;
  width: var(--pct, 0%);
  border-radius: inherit;
  background: linear-gradient(90deg, #7c3aed, #c4b5fd);
  box-shadow: 0 0 10px rgba(167, 139, 250, 0.35);
  transition: width 0.45s ease;
}

.op-insight__plats {
  list-style: none;
  margin: 0.7rem 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.op-insight__plats li {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.2rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--shade) / calc(0.22 * var(--sh)));
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.7rem;
  font-weight: 750;
}

.owner-players__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.85rem;
}

.owner-players__tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.2rem;
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: transparent;
  color: rgb(var(--ink) / calc(0.55 + var(--ia)));
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.owner-players__tab:hover {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.owner-players__tab--active {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.owner-players__tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.35rem;
  height: 1.35rem;
  padding: 0 0.35rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  font-size: 0.68rem;
  font-weight: 800;
}

.owner-players__tab--active .owner-players__tab-count {
  background: color-mix(in srgb, rgba(105, 240, 174, 0.2) var(--gk), rgb(37 99 235 / 0.2));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.owner-players__toolbar {
  margin-bottom: 0.85rem;
}

.owner-players__badge--banned {
  background: rgba(239, 83, 80, 0.18);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.owner-players__uid {
  font-size: 0.72rem;
  color: rgb(var(--ink) / calc(0.55 + var(--ia)));
}

.owner-players__search :deep(.v-field) {
  background: var(--panel-card, #0c1220) !important;
}

.owner-players__error {
  margin: 0 0 0.85rem;
  padding: 0.75rem 0.9rem;
  border-radius: 0.75rem;
  background: rgb(239 68 68 / 0.12);
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
  font-size: 0.85rem;
}

.owner-players__loading,
.owner-players__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
  min-height: 10rem;
  border-radius: 1rem;
  border: 1px dashed var(--panel-border, rgb(255 255 255 / 0.12));
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
}

.owner-players__table-wrap {
  overflow: auto;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.1));
  background: var(--panel-card, #0c1220);
}

.owner-players__table {
  width: 100%;
  border-collapse: collapse;
  min-width: 56rem;
}

.owner-players__table th,
.owner-players__table td {
  padding: 0.75rem 0.85rem;
  text-align: left;
  font-size: 0.82rem;
  border-bottom: 1px solid var(--panel-border, rgb(255 255 255 / 0.08));
  white-space: nowrap;
}

.owner-players__table th {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
}

.owner-players__table tbody tr:hover {
  background: color-mix(in srgb, rgb(105 240 174 / 0.04) var(--gk), rgb(37 99 235 / 0.04));
}

.owner-players__row--selectable,
.owner-players__row--clickable {
  cursor: pointer;
}

.owner-players__row--clickable:hover {
  background: rgb(var(--ink) / 0.03);
}

.owner-players__row--selected {
  background: color-mix(in srgb, rgb(105 240 174 / 0.08) var(--gk), rgb(37 99 235 / 0.08)) !important;
}

.owner-players__th-check,
.owner-players__td-check {
  width: 2.5rem;
  text-align: center;
}

.owner-players__th-actions,
.owner-players__td-actions {
  width: 5.5rem;
  text-align: center;
}

.owner-players__user {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 14rem;
}

.owner-players__avatar {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
}

.owner-players__avatar--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, rgb(105 240 174 / 0.15) var(--gk), rgb(37 99 235 / 0.15));
  color: var(--panel-accent, #69f0ae);
  font-weight: 800;
}

.owner-players__user-meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.owner-players__user-meta strong {
  font-size: 0.86rem;
  color: var(--panel-text, #e8eef7);
}

.owner-players__user-meta small {
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
  overflow: hidden;
  text-overflow: ellipsis;
}

.owner-players__badge {
  margin-left: 0.35rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  background: color-mix(in srgb, rgb(105 240 174 / 0.18) var(--gk), rgb(37 99 235 / 0.18));
  color: var(--panel-accent, #69f0ae);
  vertical-align: middle;
}

.owner-players__badge--mgr {
  background: rgba(96, 165, 250, 0.18);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

.owner-players__td-role {
  min-width: 7rem;
}

.owner-players__role-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-muted, #94a3b8);
}

.owner-players__role-pill[data-role="owner"] {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.owner-players__role-pill[data-role="manager"],
.owner-players__role-pill[data-role="senior"] {
  border-color: color-mix(in srgb, #60a5fa 40%, transparent);
  background: color-mix(in srgb, #60a5fa 12%, transparent);
  color: color-mix(in oklab, #60a5fa var(--ck), #005fb8);
}

.owner-players__total {
  color: var(--panel-accent, #69f0ae);
}

.owner-players__date-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  width: fit-content;
  max-width: 100%;
  padding: 0.22rem 0.55rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-muted, #94a3b8);
  font-size: 0.74rem;
  font-weight: 750;
  white-space: nowrap;
}

.owner-players__fit {
  --tone: color-mix(in srgb, #10b981 var(--gk), var(--gb));
  display: inline-grid;
  gap: 0.35rem;
  min-width: 4.6rem;
  color: var(--panel-muted, #94a3b8);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.owner-players__fit[data-tone="low"] { --tone: #f59e0b; }
.owner-players__fit[data-tone="empty"] { --tone: #ef4444; }
.owner-players__fit b {
  color: color-mix(in oklab, var(--tone) var(--tk), #0b1220);
  font-size: 1.1rem;
  font-weight: 800;
}
.owner-players__fit i {
  height: 0.4rem;
  overflow: hidden;
  border-radius: 99px;
  background: rgb(148 163 184 / 0.25);
}
.owner-players__fit u {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--tone);
  transform-origin: left;
}

.owner-players__date-chip--login {
  border-color: color-mix(in srgb, #60a5fa 35%, transparent);
  background: color-mix(in srgb, #60a5fa 10%, transparent);
  color: color-mix(in oklab, #93c5fd var(--ck), #2b639c);
}

/* Son 15 dakikada panelde */
.owner-players__date-chip--login[data-fresh="true"] {
  border-color: color-mix(in srgb, #34d399 45%, transparent);
  background: color-mix(in srgb, #34d399 14%, transparent);
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}

.owner-players__steam {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 8.5rem;
}

.owner-players__plats {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
}

.owner-players__plat-ico {
  display: inline-grid;
  place-items: center;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 0.45rem;
  border: 1px solid rgb(148 163 184 / 0.22);
  background: color-mix(in srgb, rgb(15 23 42 / 0.45) var(--dk), rgb(255 255 255 / 0.45));
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
}

.owner-players__steam-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  width: fit-content;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 750;
  background: color-mix(in srgb, rgb(27 40 56 / 0.95) var(--dk), rgb(255 255 255 / 0.95));
  border: 1px solid rgb(102 192 244 / 0.35);
  color: color-mix(in oklab, #c7d5e0 var(--tn), #0f172a);
}

.owner-players__steam-game {
  font-size: 0.72rem;
  font-weight: 650;
  color: var(--panel-accent, #69f0ae);
  max-width: 12rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

.owner-players__steam-muted {
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
  opacity: 0.85;
}

.owner-players__actions {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.owner-players__view {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: 1px solid rgba(64, 196, 255, 0.4);
  border-radius: 0.55rem;
  background: rgba(64, 196, 255, 0.1);
  color: color-mix(in oklab, #40c4ff var(--ck), #01698f);
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.owner-players__view:hover:not(:disabled) {
  background: rgba(64, 196, 255, 0.2);
  border-color: rgba(64, 196, 255, 0.65);
}

.owner-players__view:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.owner-players__delete {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border: 1px solid rgba(239, 83, 80, 0.35);
  border-radius: 0.55rem;
  background: rgba(239, 83, 80, 0.1);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}

.owner-players__delete:hover:not(:disabled) {
  background: rgba(239, 83, 80, 0.22);
  border-color: rgba(239, 83, 80, 0.6);
}

.owner-players__delete:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.owner-players__locked {
  color: var(--panel-muted, #94a3b8);
  opacity: 0.5;
}

.owner-players__confirm {
  border-radius: 1rem;
  background: color-mix(in srgb, #12161d var(--dk), #fff);
  border: 1px solid rgb(var(--ink) / 0.08);
  box-shadow: 0 24px 60px rgb(0 0 0 / calc(0.55 * var(--sh)));
}

.owner-players__confirm-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 0.75rem;
  background: rgba(239, 83, 80, 0.14);
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  flex-shrink: 0;
}

.owner-players__confirm-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.owner-players__confirm-sub {
  margin-top: 0.25rem;
  font-size: 0.88rem;
  color: rgb(var(--ink) / calc(0.62 + var(--ia)));
  line-height: 1.4;
  white-space: normal;
}

.owner-players__confirm-opts {
  margin: 0.15rem 0 0;
  padding: 0.75rem 0.9rem 0.75rem 1.35rem;
  border-radius: 0.7rem;
  background: rgb(var(--ink) / 0.04);
  border: 1px solid rgb(var(--ink) / 0.06);
  list-style: disc;
  font-size: 0.84rem;
  color: rgb(var(--ink) / calc(0.68 + var(--ia)));
  line-height: 1.45;
}

.owner-players__confirm-opts li + li {
  margin-top: 0.35rem;
}

.owner-players__confirm-opts strong {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  font-weight: 600;
}

.owner-players__confirm-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.35rem;
}
</style>
