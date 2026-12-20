<script setup lang="ts">
import Playing_Wide_Card from "~/components/common/Playing_Wide_Card.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import FitRightsCard from "~/components/play-fit/FitRightsCard.vue";
import { progressKey, useGameProgress } from "~/composables/games/useGameProgress";
import {
  fetchPlayerLists,
  fetchPlayerProfile,
  PLAYER_DETAIL_TABS,
  type PlayerDetailLists,
  type PlayerDetailProfile,
  type PlayerListGame,
} from "~/composables/admin/fetchPlayerDetail";
import type {
  PlayerListCounts,
  PlayerVisibleListKey,
} from "~/composables/games/useOwnerPlayerStats";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import {
  APP_ROLE_OPTIONS,
  roleIcon,
  type AppUserRole,
} from "~/utils/admin/userRoles";
import {
  friendProfileLabel,
  friendProfilePhoto,
  writeRoleChangeNotification,
} from "~/utils/social/friendSocial";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";
import { formatDay, formatSeen, isRecentlySeen } from "~/utils/social/formatSeen";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const route = useRoute();
const router = useRouter();
const { $firestore } = useNuxtApp();
const _store = store();

const uid = computed(() => String(route.params.uid || "").trim());

const loading = ref(true);
const errorMsg = ref("");
const profile = ref<PlayerDetailProfile | null>(null);
const lists = ref<PlayerDetailLists | null>(null);
const counts = ref<PlayerListCounts | null>(null);

const activeTab = ref<PlayerVisibleListKey | "steam">("current_games");
const roleSaving = ref(false);
const roleMsg = ref("");
const roleMenuOpen = ref(false);

function roleLabel(role: AppUserRole | string) {
  return (
    APP_ROLE_OPTIONS.find((o) => o.value === role)?.labelTr || "Kullanıcı"
  );
}

function onRoleDocClick(e: MouseEvent) {
  const t = e.target as HTMLElement | null;
  if (!t?.closest(".player-detail__role-dd")) roleMenuOpen.value = false;
}

onMounted(() => document.addEventListener("click", onRoleDocClick));
onUnmounted(() => document.removeEventListener("click", onRoleDocClick));

async function setPlayerRole(role: AppUserRole) {
  roleMenuOpen.value = false;
  if (
    !profile.value ||
    profile.value.isOwner ||
    !$firestore ||
    profile.value.role === role ||
    roleSaving.value
  ) {
    return;
  }
  roleSaving.value = true;
  roleMsg.value = "";
  try {
    await updateDoc(
      doc($firestore, "registered_users", profile.value.firestoreId),
      {
        role,
        updatedAt: serverTimestamp(),
      }
    );
    profile.value.role = role;

    const me = _store.user as Record<string, any> | null;
    const meUid = String(me?.uid || "").trim();
    if (meUid) {
      await writeRoleChangeNotification($firestore, profile.value.uid, role, {
        uid: meUid,
        name: friendProfileLabel(me, "npmrungame"),
        photo: friendProfilePhoto(me),
      });
    }
    roleMsg.value =
      role === "senior"
        ? "Üst yönetici yapıldı (site trafiğini de görür) — kullanıcıya bildirim gitti."
        : role === "manager"
          ? "Yönetici yapıldı — kullanıcıya bildirim gitti."
          : "Rol kullanıcıya düşürüldü — bildirim gitti.";
  } catch (e: any) {
    roleMsg.value = e?.message || "Rol güncellenemedi.";
  } finally {
    roleSaving.value = false;
  }
}

const steamLoading = ref(false);
const steamError = ref("");
const steamSummary = ref<{
  personaname?: string;
  avatarfull?: string;
  gameextrainfo?: string;
  personastate?: number;
  profileurl?: string;
} | null>(null);
const steamRecent = ref<
  Array<{
    appId: number;
    name: string;
    playtime2WeeksMin: number;
    playtimeForeverMin: number;
    iconUrl?: string;
    coverUrls?: string[];
  }>
>([]);
const steamOwned = ref<
  Array<{
    appId: number;
    name: string;
    playtimeForeverMin: number;
    iconUrl?: string;
    coverUrls?: string[];
  }>
>([]);
const steamOwnedCount = ref(0);

useHead({
  title: computed(() =>
    profile.value
      ? `${profile.value.displayName} · Admin | npmrungame`
      : "Oyuncu detayı | npmrungame"
  ),
  meta: [{ name: "robots", content: "noindex, nofollow" }],
});

const tabItems = computed(() =>
  PLAYER_DETAIL_TABS.map((t) => ({
    ...t,
    count:
      t.key === "steam"
        ? profile.value?.steamId
          ? steamOwnedCount.value || "—"
          : 0
        : counts.value?.[t.key as PlayerVisibleListKey] ?? 0,
    disabled: t.key === "steam" && !profile.value?.steamId,
  }))
);

const activeListGames = computed<PlayerListGame[]>(() => {
  if (!lists.value || activeTab.value === "steam") return [];
  return lists.value[activeTab.value] || [];
});

/** "Oynuyor" sekmesi: oynama süresi ve ana hikâye / yan içerik / eksiksiz oranları */
const { byId: progressById, loading: progressLoading, load: loadProgress } =
  useGameProgress();

/* Kapak 404 verirse sıradaki adaya geç (çıkmamış oyunlarda Steam dikey kapağı sık yok) */
const coverFails = ref<Record<string, number>>({});
function coverSrc(key: string, list: Array<string | undefined>) {
  return list.filter(Boolean)[coverFails.value[key] || 0] || "";
}
function onCoverError(key: string) {
  coverFails.value[key] = (coverFails.value[key] || 0) + 1;
}

function formatMinutes(min: number) {
  if (!min) return "0 dk";
  if (min < 60) return `${min} dk`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} sa ${m} dk` : `${h} sa`;
}

type PlatformTile = {
  key: string;
  icon: string;
  label: string;
  account: string;
  sub: string;
  href?: string;
};

/** Oyuncunun bağladığı platformlar (hesap adı + kısa bilgi) */
const platformTiles = computed<PlatformTile[]>(() => {
  const p = profile.value;
  if (!p) return [];
  const out: PlatformTile[] = [];
  if (p.steamId) {
    out.push({
      key: "steam",
      icon: "mdi-steam",
      label: "Steam",
      account: steamSummary.value?.personaname || "Steam hesabı",
      sub: steamOwnedCount.value
        ? `${steamOwnedCount.value} oyun`
        : steamLoading.value
          ? "Yükleniyor…"
          : "Bağlı",
      href: `https://steamcommunity.com/profiles/${p.steamId}`,
    });
  }
  if (p.psnOnlineId) {
    out.push({
      key: "psn",
      icon: "mdi-sony-playstation",
      label: "PlayStation",
      account: p.psnOnlineId,
      sub: "Bağlı",
    });
  }
  if (p.xboxGamertag) {
    out.push({
      key: "xbox",
      icon: "mdi-microsoft-xbox",
      label: "Xbox",
      account: p.xboxGamertag,
      sub: "Bağlı",
    });
  }
  for (const k of ["epic", "nintendo"] as const) {
    const c = p.companions[k];
    if (!c) continue;
    const sync = c.lastSyncAtMs ? ` · senk. ${formatSeen(c.lastSyncAtMs)}` : "";
    out.push({
      key: k,
      icon: k === "epic" ? EPIC_GAMES_ICON : "mdi-nintendo-switch",
      label: k === "epic" ? "Epic Games" : "Nintendo",
      account: "Connector",
      sub: `${c.count} oyun${sync}`,
    });
  }
  if (p.youtubeChannelId) {
    out.push({
      key: "youtube",
      icon: "mdi-youtube",
      label: "YouTube",
      account: "Kanal bağlı",
      sub: "Bağlı",
      href: `https://www.youtube.com/channel/${p.youtubeChannelId}`,
    });
  }
  return out;
});

const PART_LABELS: Record<string, string> = {
  steam: "Steam",
  psn: "PlayStation",
  xbox: "Xbox",
  epic: "Epic",
};

function formatTry(cents: number | null) {
  if (cents == null) return "—";
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

const libraryParts = computed(() => {
  const parts = Object.entries(profile.value?.libraryValueParts || {})
    .filter(([, v]) => (v || 0) > 0)
    .sort((a, b) => (b[1] || 0) - (a[1] || 0));
  const sum = parts.reduce((s, [, v]) => s + (v || 0), 0);
  return parts.map(([k, v]) => ({
    key: k,
    label: PART_LABELS[k] || k,
    text: formatTry(v || 0),
    pct: ((v || 0) / sum) * 100,
  }));
});

/** "53 gündür üye" */
const memberFor = computed(() => {
  const at = profile.value?.createdAtMs;
  if (!at) return "";
  const days = Math.floor((Date.now() - at) / 86_400_000);
  return days < 1 ? "Bugün katıldı" : `${days} gündür üye`;
});

async function loadSteam(steamId: string) {
  steamLoading.value = true;
  steamError.value = "";
  steamSummary.value = null;
  steamRecent.value = [];
  steamOwned.value = [];
  steamOwnedCount.value = 0;

  try {
    const [summaryRes, recentRes, ownedRes] = await Promise.all([
      $fetch<{ success?: boolean; data?: typeof steamSummary.value }>(
        "/api/steam/player-summary",
        { query: { steamId } }
      ).catch((e) => {
        throw e;
      }),
      $fetch<{
        success?: boolean;
        data?: { games?: typeof steamRecent.value };
      }>("/api/steam/recently-played", { query: { steamId } }).catch(() => null),
      $fetch<{
        success?: boolean;
        data?: { games?: typeof steamOwned.value; gameCount?: number };
      }>("/api/steam/owned-games", { query: { steamId } }).catch(() => null),
    ]);

    steamSummary.value = summaryRes?.data || null;
    steamRecent.value = recentRes?.data?.games || [];
    const owned = ownedRes?.data?.games || [];
    steamOwnedCount.value = ownedRes?.data?.gameCount ?? owned.length;
    steamOwned.value = [...owned]
      .sort((a, b) => (b.playtimeForeverMin || 0) - (a.playtimeForeverMin || 0))
      .slice(0, 24);
  } catch (e: any) {
    steamError.value =
      e?.data?.message ||
      e?.statusMessage ||
      e?.message ||
      "Steam verisi alınamadı.";
  } finally {
    steamLoading.value = false;
  }
}

async function load() {
  if (!_store.user?.uid || !isChannelOwner(_store.user.uid)) {
    await router.replace("/dashboard");
    return;
  }
  if (!$firestore || !uid.value) {
    errorMsg.value = "Geçersiz oyuncu.";
    loading.value = false;
    return;
  }

  loading.value = true;
  errorMsg.value = "";
  try {
    const p = await fetchPlayerProfile($firestore, uid.value);
    if (!p) {
      profile.value = null;
      lists.value = null;
      errorMsg.value = "Oyuncu bulunamadı.";
      return;
    }
    profile.value = p;
    const { lists: L, counts: C } = await fetchPlayerLists(
      $firestore,
      uid.value
    );
    lists.value = L;
    counts.value = C;

    // En dolu sekme ile başla
    const preferred: PlayerVisibleListKey[] = [
      "current_games",
      "completed_games",
      "target_2026_games",
      "upcoming_games",
    ];
    activeTab.value =
      preferred.find((k) => (C[k] || 0) > 0) || "current_games";

    void loadProgress(L.current_games, {
      player: { uid: p.uid, steamId: p.steamId },
    });

    if (p.steamId) {
      // Steam sekmesi seçili değilse arka planda yükle
      loadSteam(p.steamId);
    }
  } catch (e: any) {
    console.error("player detail:", e);
    errorMsg.value = e?.message || "Oyuncu detayı alınamadı.";
  } finally {
    loading.value = false;
  }
}

watch(
  () => [uid.value, _store.user?.uid] as const,
  () => {
    if (_store.user?.uid) load();
  },
  { immediate: true }
);

watch(activeTab, (tab) => {
  if (
    tab === "steam" &&
    profile.value?.steamId &&
    !steamSummary.value &&
    !steamLoading.value
  ) {
    loadSteam(profile.value.steamId);
  }
});
</script>

<template>
  <div class="player-detail">
    <div class="player-detail__top">
      <v-btn
        variant="text"
        color="grey-lighten-1"
        class="text-capitalize"
        prepend-icon="mdi-arrow-left"
        text="Dashboard"
        :ripple="false"
        to="/dashboard/players"
      />
    </div>

    <div v-if="loading" class="player-detail__state">
      <v-progress-circular indeterminate color="success" size="36" width="3" />
      <span>Oyuncu yükleniyor…</span>
    </div>

    <div v-else-if="errorMsg && !profile" class="player-detail__state">
      <v-icon icon="mdi-account-off-outline" size="40" color="grey" />
      <p class="mb-0">{{ errorMsg }}</p>
      <v-btn
        color="success"
        variant="tonal"
        class="text-capitalize mt-3"
        text="Geri dön"
        to="/dashboard/players"
      />
    </div>

    <template v-else-if="profile">
      <header class="player-detail__hero">
        <img
          v-if="profile.photoURL || steamSummary?.avatarfull"
          :src="profile.photoURL || steamSummary?.avatarfull!"
          alt=""
          class="player-detail__avatar"
          referrerpolicy="no-referrer"
        />
        <span v-else class="player-detail__avatar player-detail__avatar--fb">
          {{ (profile.displayName || "?").slice(0, 1).toUpperCase() }}
        </span>

        <div class="player-detail__hero-copy min-w-0">
          <p class="player-detail__eyebrow mb-1">
            Oyuncu detayı
            <span v-if="profile.isOwner" class="player-detail__owner">owner</span>
          </p>
          <PanelPageTitle :text="profile.displayName || profile.username" />
          <p class="player-detail__meta mb-0">
            <span>{{ profile.email || "—" }}</span>
          </p>
          <NuxtLink :to="`/dashboard/players/gozunden/${uid}`" class="player-detail__see">
            <v-icon icon="mdi-eye-outline" size="17" /> Kullanıcı gözünden gör
          </NuxtLink>
          <p
            v-if="steamSummary?.gameextrainfo"
            class="player-detail__playing mb-0"
          >
            Şu an oynuyor: <strong>{{ steamSummary.gameextrainfo }}</strong>
          </p>
        </div>

        <div class="player-detail__hero-stats">
          <div
            v-for="t in tabItems.filter((x) => x.key !== 'steam')"
            :key="t.key"
            class="player-detail__chip"
            :data-k="t.key"
          >
            <v-icon :icon="t.icon" size="18" />
            <strong>{{ t.count }}</strong>
            <span>{{ t.label }}</span>
          </div>
        </div>
      </header>

      <section class="player-detail__plats" aria-labelledby="player-plats-title">
        <div class="player-detail__plats-head">
          <h2 id="player-plats-title">Bağlı platformlar</h2>
          <span>{{ platformTiles.length }}</span>
        </div>
        <div class="player-detail__plats-grid">
          <component
            :is="t.href ? 'a' : 'div'"
            v-for="t in platformTiles"
            :key="t.key"
            class="player-detail__plat"
            :data-p="t.key"
            :href="t.href"
            :target="t.href ? '_blank' : undefined"
            :rel="t.href ? 'noopener noreferrer' : undefined"
          >
            <span class="player-detail__plat-ic">
              <v-icon :icon="t.icon" size="20" />
            </span>
            <span class="player-detail__plat-copy">
              <small>{{ t.label }}</small>
              <strong>{{ t.account }}</strong>
              <em>{{ t.sub }}</em>
            </span>
            <v-icon
              v-if="t.href"
              icon="mdi-open-in-new"
              size="14"
              class="player-detail__plat-ext"
            />
          </component>
          <p v-if="!platformTiles.length" class="player-detail__plats-empty">
            Henüz hiçbir platform bağlamamış.
          </p>
        </div>

        <div class="player-detail__kpis">
          <div class="player-detail__kpi" data-k="rank">
            <span class="player-detail__kpi-ic">
              <v-icon icon="mdi-trophy-outline" size="22" />
            </span>
            <div class="min-w-0">
              <small>Keşfet puanı</small>
              <strong>{{
                profile.rankPoints != null
                  ? profile.rankPoints.toLocaleString("tr-TR")
                  : "—"
              }}</strong>
            </div>
          </div>
          <div class="player-detail__kpi" data-k="joined">
            <span class="player-detail__kpi-ic">
              <v-icon icon="mdi-calendar-plus" size="22" />
            </span>
            <div class="min-w-0">
              <small>Kayıt tarihi</small>
              <strong>{{ formatDay(profile.createdAtMs) }}</strong>
              <em v-if="memberFor">{{ memberFor }}</em>
            </div>
          </div>
          <div
            class="player-detail__kpi"
            data-k="seen"
            :data-fresh="isRecentlySeen(profile.lastSeenAtMs)"
          >
            <span class="player-detail__kpi-ic">
              <v-icon icon="mdi-login-variant" size="22" />
            </span>
            <div class="min-w-0">
              <small>Son giriş</small>
              <strong>{{ formatSeen(profile.lastSeenAtMs) }}</strong>
              <em v-if="profile.lastSeenAtMs">
                {{
                  new Date(profile.lastSeenAtMs).toLocaleString("tr-TR", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                }}
              </em>
            </div>
          </div>
          <div
            class="player-detail__kpi"
            data-k="value"
            :title="
              profile.libraryValueUpdatedAtMs
                ? 'Güncellendi: ' +
                  new Date(profile.libraryValueUpdatedAtMs).toLocaleString('tr-TR')
                : ''
            "
          >
            <span class="player-detail__kpi-ic">
              <v-icon icon="mdi-cash-multiple" size="22" />
            </span>
            <div class="min-w-0">
              <small>Kütüphane değeri</small>
              <strong>{{ formatTry(profile.libraryValueTryCents) }}</strong>
            </div>
            <div v-if="libraryParts.length" class="player-detail__split">
              <div class="player-detail__split-bar" aria-hidden="true">
                <i
                  v-for="lp in libraryParts"
                  :key="lp.key"
                  :data-p="lp.key"
                  :style="{ flexGrow: lp.pct }"
                />
              </div>
              <ul>
                <li v-for="lp in libraryParts" :key="lp.key">
                  <i :data-p="lp.key" aria-hidden="true" />
                  {{ lp.label }}
                  <b>{{ lp.text }}</b>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section
        v-if="!profile.isOwner"
        class="player-detail__role-card"
        aria-labelledby="player-role-title"
      >
        <div class="player-detail__role-copy">
          <h2 id="player-role-title">Yetkilendirme</h2>
          <p>
            Yönetici paneline erişim buradan verilir. Değişince kullanıcıya
            bildirim gider.
          </p>
          <p v-if="roleMsg" class="player-detail__role-msg">{{ roleMsg }}</p>
        </div>
        <div
          class="player-detail__role-dd"
          :class="{
            'player-detail__role-dd--open': roleMenuOpen,
            'player-detail__role-dd--manager':
              profile.role === 'manager' || profile.role === 'senior',
          }"
        >
          <button
            type="button"
            class="player-detail__role-btn"
            :disabled="roleSaving"
            :aria-expanded="roleMenuOpen"
            @click.stop="roleMenuOpen = !roleMenuOpen"
          >
            <v-icon :icon="roleIcon(profile.role)" size="18" />
            <span>{{ roleLabel(profile.role) }}</span>
            <v-icon icon="mdi-chevron-down" size="18" />
          </button>
          <div
            v-if="roleMenuOpen"
            class="player-detail__role-menu"
            role="listbox"
          >
            <button
              v-for="opt in APP_ROLE_OPTIONS"
              :key="opt.value"
              type="button"
              class="player-detail__role-opt"
              :class="{
                'player-detail__role-opt--on': profile.role === opt.value,
              }"
              role="option"
              :aria-selected="profile.role === opt.value"
              @click="setPlayerRole(opt.value)"
            >
              <v-icon :icon="roleIcon(opt.value)" size="16" />
              {{ opt.labelTr }}
              <v-icon
                v-if="profile.role === opt.value"
                icon="mdi-check"
                size="16"
                class="player-detail__role-check"
              />
            </button>
          </div>
        </div>
      </section>

      <FitRightsCard v-if="isChannelOwner(_store.user?.uid)" :uid="uid" />

      <p v-if="errorMsg" class="player-detail__error">{{ errorMsg }}</p>

      <div class="player-detail__tabs" role="tablist">
        <button
          v-for="t in tabItems"
          :key="t.key"
          type="button"
          class="player-detail__tab"
          :class="{
            'player-detail__tab--active': activeTab === t.key,
            'player-detail__tab--disabled': t.disabled,
          }"
          :disabled="t.disabled"
          role="tab"
          :aria-selected="activeTab === t.key"
          @click="!t.disabled && (activeTab = t.key)"
        >
          <v-icon :icon="t.icon" size="16" />
          {{ t.label }}
          <span class="player-detail__tab-n">{{ t.count }}</span>
        </button>
        <NuxtLink
          v-if="activeTab !== 'steam'"
          :to="{ path: `/dashboard/players/gozunden/${uid}`, query: { sayfa: activeTab } }"
          class="player-detail__see player-detail__see--tab"
        >
          <v-icon icon="mdi-eye-outline" size="16" /> Bu sayfayı onun gözünden gör
        </NuxtLink>
      </div>

      <!-- Liste sekmeleri -->
      <section v-if="activeTab !== 'steam'" class="player-detail__panel">
        <div v-if="!activeListGames.length" class="player-detail__empty">
          Bu listede oyun yok.
        </div>
        <div v-else-if="activeTab === 'current_games'" class="player-detail__playing-list">
          <Playing_Wide_Card
            v-for="(g, i) in activeListGames"
            :key="g.firestoreId"
            :item="g"
            :index="i"
            :progress="progressById[progressKey(g)]"
            :loading="progressLoading"
            other
          />
        </div>
        <div v-else class="player-detail__grid">
          <article
            v-for="g in activeListGames"
            :key="g.firestoreId"
            class="player-detail__card"
          >
            <img
              v-if="coverSrc(g.firestoreId, g.covers)"
              :src="coverSrc(g.firestoreId, g.covers)"
              alt=""
              loading="lazy"
              class="player-detail__cover"
              @error="onCoverError(g.firestoreId)"
            />
            <span v-else class="player-detail__cover player-detail__cover--none">
              <v-icon icon="mdi-gamepad-variant" size="18" />
            </span>
            <div class="player-detail__card-body">
              <h3 class="player-detail__game-name">{{ g.name }}</h3>
              <p class="player-detail__game-sub mb-0">
                <span v-if="g.released">{{ String(g.released).slice(0, 4) }}</span>
                <span v-if="g.metacritic"> · Meta {{ g.metacritic }}</span>
              </p>
            </div>
          </article>
        </div>
      </section>

      <!-- Steam sekmesi -->
      <section v-else class="player-detail__panel">
        <div v-if="!profile.steamId" class="player-detail__empty">
          Bu oyuncu Steam hesabını bağlamamış.
        </div>
        <div v-else-if="steamLoading" class="player-detail__state player-detail__state--in">
          <v-progress-circular indeterminate color="#66c0f4" size="28" width="2" />
          <span>Steam taranıyor…</span>
        </div>
        <div v-else-if="steamError" class="player-detail__error">
          {{ steamError }}
        </div>
        <template v-else>
          <div class="player-detail__steam-head">
            <div>
              <p class="player-detail__steam-label mb-1">Steam profil</p>
              <p class="player-detail__steam-name mb-0">
                {{ steamSummary?.personaname || "—" }}
              </p>
              <p v-if="steamSummary?.gameextrainfo" class="player-detail__playing mb-0 mt-1">
                Oynuyor: <strong>{{ steamSummary.gameextrainfo }}</strong>
              </p>
            </div>
            <div class="player-detail__steam-counts">
              <div>
                <span>Kütüphane</span>
                <strong>{{ steamOwnedCount }}</strong>
              </div>
              <div>
                <span>Son oynanan</span>
                <strong>{{ steamRecent.length }}</strong>
              </div>
            </div>
            <a
              v-if="steamSummary?.profileurl"
              :href="steamSummary.profileurl"
              target="_blank"
              rel="noopener noreferrer"
              class="player-detail__steam-link"
            >
              Steam’de aç
              <v-icon icon="mdi-open-in-new" size="14" />
            </a>
          </div>

          <h3 class="player-detail__section-title">Son oynananlar</h3>
          <div v-if="!steamRecent.length" class="player-detail__empty player-detail__empty--sm">
            Son 2 haftada oyun yok (veya profil gizli).
          </div>
          <div v-else class="player-detail__steam-row">
            <article
              v-for="g in steamRecent"
              :key="`r-${g.appId}`"
              class="player-detail__steam-card"
            >
              <img
                :src="coverSrc(`steam-${g.appId}`, [...(g.coverUrls || []), g.iconUrl])"
                alt=""
                @error="onCoverError(`steam-${g.appId}`)"
                class="player-detail__steam-img"
              />
              <div class="min-w-0">
                <p class="player-detail__steam-game mb-0">{{ g.name }}</p>
                <small>
                  2 hf: {{ formatMinutes(g.playtime2WeeksMin) }} · toplam
                  {{ formatMinutes(g.playtimeForeverMin) }}
                </small>
              </div>
            </article>
          </div>

          <h3 class="player-detail__section-title">
            En çok oynananlar (kütüphane)
          </h3>
          <div v-if="!steamOwned.length" class="player-detail__empty player-detail__empty--sm">
            Kütüphane okunamadı (gizli olabilir).
          </div>
          <div v-else class="player-detail__steam-row">
            <article
              v-for="g in steamOwned"
              :key="`o-${g.appId}`"
              class="player-detail__steam-card"
            >
              <img
                :src="coverSrc(`steam-${g.appId}`, [...(g.coverUrls || []), g.iconUrl])"
                alt=""
                @error="onCoverError(`steam-${g.appId}`)"
                class="player-detail__steam-img"
              />
              <div class="min-w-0">
                <p class="player-detail__steam-game mb-0">{{ g.name }}</p>
                <small>{{ formatMinutes(g.playtimeForeverMin) }}</small>
              </div>
              <a
                v-if="profile.steamId"
                class="player-detail__ach-link"
                :href="`https://steamcommunity.com/profiles/${profile.steamId}/stats/${g.appId}/?tab=achievements`"
                target="_blank"
                rel="noopener noreferrer"
                title="Steam başarımları"
              >
                <v-icon icon="mdi-trophy-outline" size="16" />
              </a>
            </article>
          </div>
          <p class="player-detail__hint">
            Kupa ikonu oyuncunun Steam başarımlar sayfasını açar (profil herkese
            açıksa görünür).
          </p>
        </template>
      </section>
    </template>
  </div>
</template>

<style scoped>
.player-detail {
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2.5rem;
}

.player-detail__top {
  margin-bottom: 0.5rem;
}

.player-detail__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  min-height: 12rem;
  color: rgb(var(--ink) / calc(0.55 + var(--ia)));
  font-size: 0.88rem;
}

.player-detail__state--in {
  min-height: 6rem;
  flex-direction: row;
}

.player-detail__hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  padding: 1.1rem 1.15rem;
  margin-bottom: 1rem;
  border-radius: 1.1rem;
  border: 1px solid color-mix(in srgb, rgba(105, 240, 174, 0.28) var(--gk), rgb(37 99 235 / 0.28));
  background: linear-gradient(
    135deg,
    rgba(105, 240, 174, 0.1) 0%,
    rgba(0, 0, 0, 0.4) 55%
  );
}

.player-detail__plats {
  margin: 0 0 1rem;
  padding: 1rem 1.1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.player-detail__plats-head {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.player-detail__plats-head h2 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  color: var(--panel-text, #e8eef7);
}

.player-detail__plats-head span {
  min-width: 1.4rem;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 800;
  text-align: center;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
}

.player-detail__plats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(13.5rem, 1fr));
  gap: 0.6rem;
}

.player-detail__plat {
  --pc: 148 163 184;
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.7rem 0.8rem;
  border-radius: 0.85rem;
  border: 1px solid rgb(var(--pc) / 0.28);
  background: linear-gradient(135deg, rgb(var(--pc) / 0.14), rgb(var(--pc) / 0.03) 70%);
  color: inherit;
  text-decoration: none;
  transition: transform 0.15s ease, border-color 0.15s ease;
}

a.player-detail__plat:hover {
  transform: translateY(-1px);
  border-color: rgb(var(--pc) / 0.6);
}

.player-detail__plat[data-p="steam"] { --pc: 102 192 244; }
.player-detail__plat[data-p="psn"] { --pc: 59 130 246; }
.player-detail__plat[data-p="xbox"] { --pc: 34 197 94; }
.player-detail__plat[data-p="epic"] { --pc: 226 232 240; }
.player-detail__plat[data-p="nintendo"] { --pc: 239 68 68; }
.player-detail__plat[data-p="youtube"] { --pc: 248 113 113; }

.player-detail__plat-ic {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 0.7rem;
  color: rgb(var(--pc));
  background: rgb(var(--pc) / 0.16);
}

.player-detail__plat-copy {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.25;
}

.player-detail__plat-copy small {
  font-size: 0.64rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: rgb(var(--pc));
}

.player-detail__plat-copy strong {
  overflow: hidden;
  font-size: 0.88rem;
  font-weight: 800;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--panel-text, #e8eef7);
}

.player-detail__plat-copy em {
  font-size: 0.72rem;
  font-style: normal;
  color: var(--panel-muted, #94a3b8);
}

.player-detail__plat-ext {
  position: absolute;
  top: 0.55rem;
  right: 0.55rem;
  opacity: 0.45;
}

.player-detail__plats-empty {
  margin: 0;
  font-size: 0.82rem;
  color: var(--panel-muted, #94a3b8);
}

.player-detail__kpis {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
  margin-top: 0.75rem;
  padding-top: 0.75rem;
  border-top: 1px dashed var(--panel-border, rgb(255 255 255 / 0.08));
}

.player-detail__kpi {
  --kc: 251 191 36;
  display: flex;
  align-items: center;
  gap: 0.8rem;
  min-width: 0;
  padding: 0.9rem 1rem;
  border-radius: 0.95rem;
  border: 1px solid rgb(var(--kc) / 0.28);
  background: linear-gradient(135deg, rgb(var(--kc) / 0.13), rgb(var(--kc) / 0.02) 65%);
}

.player-detail__kpi[data-k="joined"] {
  --kc: 167 139 250;
}

.player-detail__kpi[data-k="seen"] {
  --kc: 56 189 248;
}

.player-detail__kpi[data-k="value"],
.player-detail__kpi[data-fresh="true"] {
  --kc: 52 211 153;
}

.player-detail__kpi[data-k="value"] {
  grid-column: 1 / -1;
}

.player-detail__kpi em {
  display: block;
  font-size: 0.72rem;
  font-style: normal;
  color: var(--panel-muted, #94a3b8);
}

.player-detail__kpi-ic {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.8rem;
  color: rgb(var(--kc));
  background: rgb(var(--kc) / 0.16);
}

.player-detail__kpi small {
  display: block;
  font-size: 0.72rem;
  font-weight: 700;
  white-space: nowrap;
  color: var(--panel-muted, #94a3b8);
}

.player-detail__kpi strong {
  display: block;
  font-size: 1.5rem;
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--panel-text, #e8eef7);
}

/* Değerin platformlara dağılımı */
.player-detail__split {
  flex: 1;
  min-width: 0;
  margin-left: 0.6rem;
}

.player-detail__split-bar {
  display: flex;
  gap: 2px;
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
}

.player-detail__split-bar i {
  flex: 1 1 0;
  min-width: 3px;
}

.player-detail__split [data-p] { background: #94a3b8; }
.player-detail__split [data-p="steam"] { background: #66c0f4; }
.player-detail__split [data-p="psn"] { background: #3b82f6; }
.player-detail__split [data-p="xbox"] { background: #22c55e; }

.player-detail__split ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 1rem;
  margin: 0.55rem 0 0;
  padding: 0;
  list-style: none;
}

.player-detail__split li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.74rem;
  white-space: nowrap;
  color: var(--panel-muted, #94a3b8);
}

.player-detail__split li i {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 999px;
}

.player-detail__split li b {
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
}

@media (max-width: 760px) {
  .player-detail__kpis {
    grid-template-columns: minmax(0, 1fr);
  }

  .player-detail__kpi {
    flex-wrap: wrap;
  }

  .player-detail__split {
    flex-basis: 100%;
    margin-left: 0;
  }
}

.player-detail__role-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin: 0 0 1rem;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
}

.player-detail__role-copy h2 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  color: var(--panel-text, #e8eef7);
}

.player-detail__role-copy p {
  margin: 0.35rem 0 0;
  max-width: 28rem;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--panel-muted, #94a3b8);
}

.player-detail__role-msg {
  color: var(--panel-accent, #69f0ae) !important;
  font-weight: 700;
}

.player-detail__role-dd {
  position: relative;
  min-width: 11rem;
}

.player-detail__role-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  min-height: 2.4rem;
  padding: 0.4rem 0.75rem 0.4rem 0.85rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.16));
  background: var(--panel-soft, #1a2333);
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.86rem;
  font-weight: 750;
  cursor: pointer;
}

.player-detail__role-dd--manager .player-detail__role-btn {
  border-color: color-mix(in srgb, #60a5fa 42%, transparent);
  background: color-mix(in srgb, #60a5fa 12%, var(--panel-soft, #1a2333));
  color: color-mix(in oklab, #60a5fa var(--ck), #005fb8);
}

/* Etiket kalan alanı kaplar → ok simgesi sağ kenara yaslanır, yazıya yapışmaz */
.player-detail__role-btn > span {
  flex: 1;
  min-width: 0;
  text-align: left;
  white-space: nowrap;
}
.player-detail__role-btn > .v-icon:last-child {
  margin-left: 0.6rem;
}

.player-detail__role-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.player-detail__role-dd--open .player-detail__role-btn .v-icon:last-child {
  transform: rotate(180deg);
}

.player-detail__role-menu {
  position: absolute;
  top: calc(100% + 0.4rem);
  right: 0;
  left: 0;
  z-index: 5;
  padding: 0.35rem;
  border-radius: 0.9rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.14));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, 0 12px 28px rgba(0, 0, 0, 0.28));
  display: grid;
  gap: 0.2rem;
}

.player-detail__role-opt {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  min-height: 2.15rem;
  padding: 0.4rem 0.6rem;
  border: 0;
  border-radius: 0.65rem;
  background: transparent;
  color: var(--panel-text, #e8eef7);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
  text-align: left;
}

.player-detail__role-opt:hover {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
}

.player-detail__role-opt--on {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, transparent);
  color: var(--panel-accent, #69f0ae);
}

.player-detail__role-check {
  margin-left: auto;
}

.player-detail__avatar {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 999px;
  object-fit: cover;
  border: 2px solid color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  flex-shrink: 0;
}

.player-detail__avatar--fb {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.15) var(--gk), rgb(37 99 235 / 0.15));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-weight: 800;
  font-size: 1.4rem;
}

.player-detail__hero-copy {
  flex: 1;
  min-width: 12rem;
}

.player-detail__eyebrow {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.player-detail__owner {
  margin-left: 0.35rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(105, 240, 174, 0.18) var(--gk), rgb(37 99 235 / 0.18));
  font-size: 0.62rem;
}

.player-detail__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.45rem;
  margin-top: 0.35rem;
  font-size: 0.78rem;
  color: rgb(var(--ink) / calc(0.5 + var(--ia)));
}
.player-detail__steam-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.player-detail__playing {
  margin-top: 0.35rem;
  font-size: 0.8rem;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.player-detail__hero-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(5rem, 1fr));
  gap: 0.5rem;
}

.player-detail__chip {
  --cc: var(--brand-52);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.65rem 0.5rem 0.55rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--cc) / 0.28);
  background: linear-gradient(180deg, rgb(var(--cc) / 0.15), rgb(var(--cc) / 0.03));
}

.player-detail__chip[data-k="completed_games"] { --cc: 251 191 36; }
.player-detail__chip[data-k="target_2026_games"] { --cc: 244 114 182; }
.player-detail__chip[data-k="upcoming_games"] { --cc: 56 189 248; }

.player-detail__chip .v-icon {
  color: rgb(var(--cc));
}

.player-detail__chip strong {
  margin-top: 0.25rem;
  font-size: 1.35rem;
  font-weight: 900;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
  color: var(--panel-text, #e8eef7);
}

.player-detail__chip span {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

@media (max-width: 760px) {
  .player-detail__hero-stats {
    width: 100%;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

.player-detail__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 0.85rem;
}

.player-detail__tab {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.15rem;
  padding: 0.3rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: transparent;
  color: rgb(var(--ink) / calc(0.55 + var(--ia)));
  font: inherit;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
}

.player-detail__tab:hover:not(:disabled) {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}

.player-detail__tab--active {
  border-color: color-mix(in srgb, rgba(105, 240, 174, 0.45) var(--gk), rgb(37 99 235 / 0.45));
  background: color-mix(in srgb, rgba(105, 240, 174, 0.12) var(--gk), rgb(37 99 235 / 0.12));
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
}

.player-detail__tab--disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.player-detail__tab-n {
  min-width: 1.2rem;
  padding: 0 0.3rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  font-size: 0.68rem;
  text-align: center;
}

.player-detail__panel {
  padding: 0.85rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: color-mix(in srgb, rgba(12, 18, 32, 0.9) var(--dk), rgb(255 255 255 / 0.9));
}

.player-detail__empty {
  text-align: center;
  padding: 2rem 1rem;
  color: rgb(var(--ink) / calc(0.4 + var(--ia)));
  font-size: 0.86rem;
}

.player-detail__empty--sm {
  padding: 1rem;
}

.player-detail__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
}

@media (min-width: 700px) {
  .player-detail__grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 1000px) {
  .player-detail__grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

/* Oynuyor: "Şu an oynadıklarım" gibi tam genişlikte kart */
.player-detail__playing-list {
  display: grid;
  gap: 1rem;
}

.player-detail__see {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.15rem;
  margin-top: 0.6rem;
  padding: 0 0.9rem;
  border-radius: 999px;
  background: rgb(245 158 11 / 0.16);
  color: color-mix(in oklab, #fcd34d var(--ck), #755e01);
  font-size: 0.8rem;
  font-weight: 700;
  text-decoration: none;
}
.player-detail__see:hover {
  background: rgb(245 158 11 / 0.28);
}
.player-detail__see--tab {
  margin: 0 0 0 auto;
}

.player-detail__card-body {
  flex: 1;
  min-width: 0;
}

.player-detail__card {
  display: flex;
  gap: 0.65rem;
  padding: 0.45rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--shade) / calc(0.25 * var(--sh)));
  min-height: 4.5rem;
}

.player-detail__cover {
  width: 2.75rem;
  height: 3.7rem;
  object-fit: cover;
  border-radius: 0.4rem;
  flex-shrink: 0;
  background: color-mix(in srgb, #111 var(--dk), #fff);
}

.player-detail__cover--none {
  display: grid;
  place-items: center;
  color: rgb(var(--ink) / calc(0.3 + var(--ia)));
}

.player-detail__game-name {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 750;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  line-height: 1.25;
}

.player-detail__game-sub {
  margin-top: 0.25rem;
  font-size: 0.7rem;
  color: rgb(var(--ink) / calc(0.42 + var(--ia)));
}

.player-detail__steam-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 1.15rem;
  padding-bottom: 0.85rem;
  border-bottom: 1px solid rgb(var(--ink) / 0.08);
}

.player-detail__steam-label {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.player-detail__steam-name {
  font-size: 1.15rem;
  font-weight: 800;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}

.player-detail__steam-counts {
  display: flex;
  gap: 0.75rem;
  margin-left: auto;
}

.player-detail__steam-counts div {
  display: flex;
  flex-direction: column;
  padding: 0.4rem 0.65rem;
  border-radius: 0.65rem;
  background: rgba(102, 192, 244, 0.08);
  border: 1px solid rgba(102, 192, 244, 0.22);
}

.player-detail__steam-counts span {
  font-size: 0.62rem;
  color: rgb(var(--ink) / calc(0.45 + var(--ia)));
}

.player-detail__steam-counts strong {
  font-size: 1.05rem;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
}

.player-detail__steam-link {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  text-decoration: none;
}

.player-detail__section-title {
  margin: 0 0 0.65rem;
  font-size: 0.88rem;
  font-weight: 800;
  color: rgb(var(--ink) / calc(0.85 + var(--ia)));
}

.player-detail__steam-row {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-bottom: 1.25rem;
}

.player-detail__steam-card {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.45rem 0.55rem;
  border-radius: 0.65rem;
  border: 1px solid rgb(var(--ink) / 0.07);
  background: rgb(var(--shade) / calc(0.22 * var(--sh)));
}

.player-detail__steam-img {
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.4rem;
  object-fit: cover;
  background: color-mix(in srgb, #111 var(--dk), #fff);
  flex-shrink: 0;
}

.player-detail__steam-game {
  font-size: 0.82rem;
  font-weight: 700;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.player-detail__steam-card small {
  font-size: 0.68rem;
  color: rgb(var(--ink) / calc(0.42 + var(--ia)));
}

.player-detail__ach-link {
  margin-left: auto;
  display: inline-flex;
  color: rgb(var(--ink) / calc(0.35 + var(--ia)));
}

.player-detail__ach-link:hover {
  color: color-mix(in oklab, #ffc448 var(--ck), #7c5a02);
}

.player-detail__hint {
  margin: 0;
  font-size: 0.72rem;
  color: rgb(var(--ink) / calc(0.38 + var(--ia)));
  line-height: 1.4;
}

.player-detail__error {
  margin: 0 0 0.75rem;
  padding: 0.65rem 0.85rem;
  border-radius: 0.65rem;
  background: rgba(239, 83, 80, 0.12);
  color: color-mix(in oklab, #fecaca var(--ck), #90474a);
  font-size: 0.84rem;
}
</style>
