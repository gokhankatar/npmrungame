<script setup lang="ts">
import PanelNotifyBell from "~/components/panel/PanelNotifyBell.vue";
import PanelLastAchievement from "~/components/panel/PanelLastAchievement.vue";
import DiscoverFeedRow from "~/components/discover/DiscoverFeedRow.vue";
import DiscoverKesfetSkeleton from "~/components/discover/DiscoverKesfetSkeleton.vue";
import Discover_Pagination from "~/components/common/Discover_Pagination.vue";
import { useDiscoverSocial } from "~/composables/useDiscoverSocial";
import {
  DISCOVER_FEED_FILTERS,
  DISCOVER_FEED_PAGE_SIZE,
  filterDiscoverFeed,
  type DiscoverFeedFilter,
} from "~/utils/discoverFeed";

definePageMeta({
  layout: false,
});

useSeoMeta({
  title: "Akış · Keşfet · npmrungame",
  description:
    "Topluluk akışı — son kazanılan başarımlar ve oyun bitirmeleri.",
  robots: "index, follow",
});

const {
  loading,
  errorMsg,
  meUid,
  feed,
  loadDiscover,
} = useDiscoverSocial();

let achSyncBusy = false;
async function onAchievementsSynced(count: number) {
  if (achSyncBusy || count <= 0) return;
  achSyncBusy = true;
  try {
    await loadDiscover({ silent: true });
  } finally {
    achSyncBusy = false;
  }
}

const route = useRoute();
const router = useRouter();
const navOpen = ref(false);

function closeNav() {
  navOpen.value = false;
}

watch(navOpen, (open) => {
  if (!import.meta.client) return;
  document.documentElement.style.overflow = open ? "hidden" : "";
});

watch(
  () => route.path,
  () => closeNav()
);

onUnmounted(() => {
  if (import.meta.client) document.documentElement.style.overflow = "";
});

function parseFilter(raw: unknown): DiscoverFeedFilter {
  const v = String(raw || "all");
  if (DISCOVER_FEED_FILTERS.some((f) => f.id === v)) {
    return v as DiscoverFeedFilter;
  }
  return "all";
}

const activeFilter = computed(() => parseFilter(route.query.f));

const page = computed(() => {
  const n = Number(route.query.p || 1);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
});

const filteredFeed = computed(() =>
  filterDiscoverFeed(feed.value, activeFilter.value)
);

const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredFeed.value.length / DISCOVER_FEED_PAGE_SIZE))
);

const safePage = computed(() =>
  Math.min(page.value, totalPages.value)
);

const pageItems = computed(() => {
  const start = (safePage.value - 1) * DISCOVER_FEED_PAGE_SIZE;
  return filteredFeed.value.slice(start, start + DISCOVER_FEED_PAGE_SIZE);
});

const filterCounts = computed(() => {
  const pool = filterDiscoverFeed(feed.value, "all");
  const counts: Record<DiscoverFeedFilter, number> = {
    all: pool.length,
    completed: 0,
    achievement: 0,
  };
  for (const item of pool) {
    if (item.type === "achievement" || item.type === "completed") {
      counts[item.type] += 1;
    }
  }
  return counts;
});

async function setFilter(id: DiscoverFeedFilter) {
  const query: Record<string, string> = {};
  if (id !== "all") query.f = id;
  await router.replace({ path: "/kesfet/akis", query });
  if (import.meta.client) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

async function goPage(next: number) {
  const query: Record<string, string> = {};
  if (activeFilter.value !== "all") query.f = activeFilter.value;
  if (next > 1) query.p = String(next);
  await router.replace({ path: "/kesfet/akis", query });
  if (import.meta.client) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

watch([totalPages, page], ([tp, p]) => {
  if (p > tp) void goPage(tp);
});

</script>

<template>
  <div class="akis">
    <ClientOnly>
      <PanelLastAchievement
        sync-only
        class="akis__ach-sync"
        @synced="onAchievementsSynced"
      />
    </ClientOnly>
    <div class="akis__bg" aria-hidden="true">
      <img
        src="/media/misc/auth-bg.jpg"
        alt=""
        class="akis__bg-img"
        width="1920"
        height="1080"
      />
      <div class="akis__veil" />
    </div>

    <header class="akis__nav">
      <NuxtLink to="/" class="akis__brand" aria-label="npmrungame anasayfa">
        <img
          src="/media/brand/oyuntakip-logo.png"
          alt=""
          class="akis__logo"
          width="40"
          height="40"
        />
        <span class="akis__brand-text">
          <strong>npmrungame</strong>
          <small>akış</small>
        </span>
      </NuxtLink>
      <div class="akis__nav-end">
        <PanelNotifyBell v-if="meUid" variant="bar" />
        <button
          type="button"
          class="akis__menu-btn"
          :aria-expanded="navOpen"
          aria-controls="akis-nav-panel"
          :aria-label="navOpen ? 'Menüyü kapat' : 'Menüyü aç'"
          @click="navOpen = !navOpen"
        >
          <v-icon :icon="navOpen ? 'mdi-close' : 'mdi-menu'" size="22" />
        </button>
        <nav class="akis__nav-links" aria-label="Akış menü">
          <NuxtLink to="/kesfet">Keşfet</NuxtLink>
          <NuxtLink to="/en-cok-oynananlar">En çok oynananlar</NuxtLink>
          <NuxtLink v-if="meUid" to="/dashboard" class="akis__cta"
            >Panele dön</NuxtLink
          >
          <NuxtLink v-else to="/basla" class="akis__cta">Başla</NuxtLink>
        </nav>
      </div>
    </header>

    <div
      v-if="navOpen"
      id="akis-nav-panel"
      class="akis__sheet"
      role="dialog"
      aria-modal="true"
      aria-label="Menü"
    >
      <nav class="akis__sheet-links" aria-label="Mobil menü">
        <NuxtLink to="/kesfet" @click="closeNav">Keşfet</NuxtLink>
        <NuxtLink to="/en-cok-oynananlar" @click="closeNav">En çok oynananlar</NuxtLink>
        <NuxtLink
          v-if="meUid"
          to="/dashboard"
          class="akis__cta"
          @click="closeNav"
          >Panele dön</NuxtLink
        >
        <NuxtLink v-else to="/basla" class="akis__cta" @click="closeNav"
          >Başla</NuxtLink
        >
      </nav>
      <div class="akis__sheet-prefs">
        <CommonAppPreferences variant="inline" />
      </div>
    </div>

    <main class="akis__main">
      <header class="akis__hero">
        <div class="akis__hero-top">
          <h1 class="akis__title">
            <v-icon icon="mdi-timeline-text" size="28" class="akis__title-ico" />
            <span class="akis__title-shine">Akış</span>
          </h1>
          <NuxtLink to="/kesfet" class="akis__back">
            Keşfet’e dön
            <v-icon icon="mdi-arrow-right" size="16" />
          </NuxtLink>
        </div>
        <p class="akis__lead">
          Son kazanılan başarımlar ve bitirmeler — filtreyle ayırabilirsin.
        </p>
      </header>

      <DiscoverKesfetSkeleton
        v-if="loading"
        variant="feed"
        :feed-count="8"
      />

      <div v-else-if="errorMsg" class="akis__state akis__state--err">
        <strong>Akış açılamadı</strong>
        <span>{{ errorMsg }}</span>
      </div>

      <template v-else>
        <div class="akis__filters" role="tablist" aria-label="Akış filtreleri">
          <button
            v-for="f in DISCOVER_FEED_FILTERS"
            :key="f.id"
            type="button"
            class="akis__filter"
            role="tab"
            :aria-selected="activeFilter === f.id"
            :data-active="activeFilter === f.id ? '1' : undefined"
            :data-type="f.id"
            @click="setFilter(f.id)"
          >
            <span>{{ f.label }}</span>
            <small>{{ filterCounts[f.id] }}</small>
          </button>
        </div>

        <div v-if="pageItems.length" class="akis__feed">
          <DiscoverFeedRow
            v-for="(item, i) in pageItems"
            :key="item.id"
            :item="item"
            :index="i"
          />
        </div>
        <div v-else class="akis__empty">
          <v-icon icon="mdi-timeline-clock-outline" size="36" />
          <strong>Bu filtrede hareket yok</strong>
          <span>Yeni başarım veya bitirme gelince burada görünür.</span>
        </div>

        <div v-if="filteredFeed.length > DISCOVER_FEED_PAGE_SIZE" class="akis__pager">
          <Discover_Pagination
            :current-page="safePage"
            :total-pages="totalPages"
            :total-count="filteredFeed.length"
            count-label="hareket"
            :can-prev="safePage > 1"
            :can-next="safePage < totalPages"
            @prev="goPage(safePage - 1)"
            @next="goPage(safePage + 1)"
            @go="goPage"
          />
        </div>
      </template>
    </main>
  </div>
</template>

<style scoped>
.akis__ach-sync {
  position: absolute;
  width: 0;
  height: 0;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}

.akis {
  --akis-ink: #e8eef7;
  --akis-muted: rgba(232, 238, 247, 0.68);
  position: relative;
  min-height: 100vh;
  color: var(--akis-ink);
  font-family: Montserrat, system-ui, sans-serif;
  overflow-x: hidden;
}

.akis__bg {
  position: fixed;
  inset: 0;
  z-index: 0;
}

.akis__bg-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: saturate(0.85) brightness(0.35);
}

.akis__veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(60% 50% at 20% 0%, rgba(52, 211, 153, 0.14), transparent 55%),
    linear-gradient(180deg, rgba(4, 7, 13, 0.55), #04070d 72%);
}

.akis__nav,
.akis__main,
.akis__sheet {
  position: relative;
  z-index: 1;
}

.akis__nav {
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  max-width: 880px;
  margin: 0 auto;
  padding: 1rem 1.25rem;
}

.akis__nav-end {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.akis__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  color: inherit;
  text-decoration: none;
}

.akis__logo {
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.16);
}

.akis__brand-text {
  display: grid;
  gap: 0.05rem;
  line-height: 1.1;
}

.akis__brand-text strong {
  font-size: 0.98rem;
  font-weight: 850;
}

.akis__brand-text small {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(110, 231, 183, 0.85);
}

.akis__nav-links {
  display: flex;
  align-items: center;
  gap: 0.85rem;
}

.akis__nav-links a {
  color: rgba(232, 238, 247, 0.78);
  text-decoration: none;
  font-size: 0.86rem;
  font-weight: 700;
}

.akis__nav-links a:hover,
.akis__nav-links a.router-link-active {
  color: #fff;
}

.akis__cta {
  padding: 0.45rem 0.85rem;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.16);
  border: 1px solid rgba(52, 211, 153, 0.35);
  color: #6ee7b7 !important;
}

.akis__menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.75rem;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(8, 12, 20, 0.72);
  color: #e8eef7;
  cursor: pointer;
}

.akis__sheet {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: grid;
  align-content: start;
  gap: 1rem;
  padding: 5.5rem 1.25rem 1.5rem;
  background: rgba(4, 7, 13, 0.96);
}

.akis__sheet-links {
  display: grid;
  gap: 0.55rem;
}

.akis__sheet-links a {
  display: block;
  padding: 0.85rem 1rem;
  border-radius: 0.85rem;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(8, 12, 20, 0.8);
  color: #e8eef7;
  text-decoration: none;
  font-weight: 750;
}

.akis__sheet-prefs {
  padding-top: 0.5rem;
}

.akis__main {
  max-width: 880px;
  margin: 0 auto;
  padding: 0.5rem 1.25rem 3.5rem;
}

.akis__hero {
  margin-bottom: 1.25rem;
}

.akis__hero-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  margin-bottom: 0.35rem;
}

.akis__back {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
  color: rgba(110, 231, 183, 0.9);
  text-decoration: none;
  font-size: 0.82rem;
  font-weight: 750;
}

.akis__title {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-size: clamp(1.7rem, 4vw, 2.2rem);
  font-weight: 900;
  letter-spacing: -0.04em;
}

.akis__title-ico {
  color: #69f0ae;
  filter: drop-shadow(0 0 12px rgba(105, 240, 174, 0.4));
}

.akis__title-shine {
  background: linear-gradient(
    105deg,
    #ffffff 0%,
    #a7f3d0 28%,
    #69f0ae 48%,
    #e8fff5 62%,
    #86efac 82%,
    #ffffff 100%
  );
  background-size: 220% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  animation: akis-title-shimmer 2.4s linear infinite;
}

@keyframes akis-title-shimmer {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -120% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .akis__title-shine {
    animation: none;
    background: linear-gradient(180deg, #fff 20%, #a7f3d0 100%);
    background-size: 100% 100%;
  }
}

.akis__lead {
  margin: 0;
  color: var(--akis-muted);
  font-size: 0.92rem;
  font-weight: 600;
  max-width: 36rem;
}

.akis__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 1rem;
}

.akis__filter {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(8, 12, 20, 0.7);
  color: rgba(232, 238, 247, 0.78);
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
}

.akis__filter small {
  font-size: 0.7rem;
  font-weight: 800;
  color: rgba(148, 163, 184, 0.95);
}

.akis__filter[data-active="1"] {
  border-color: rgba(52, 211, 153, 0.45);
  background: rgba(52, 211, 153, 0.12);
  color: #fff;
}

.akis__filter[data-active="1"] small {
  color: #6ee7b7;
}

.akis__filter[data-type="completed"][data-active="1"] {
  border-color: rgba(251, 191, 36, 0.45);
  background: rgba(251, 191, 36, 0.1);
}

.akis__filter[data-type="completed"][data-active="1"] small {
  color: #fbbf24;
}

.akis__filter[data-type="achievement"][data-active="1"] {
  border-color: rgba(251, 191, 36, 0.5);
  background: rgba(251, 191, 36, 0.12);
}

.akis__filter[data-type="achievement"][data-active="1"] small {
  color: #fbbf24;
}

.akis__feed {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.55rem;
  width: 100%;
}

.akis__feed :deep(.dff-toast),
.akis__feed :deep(.dff-steam),
.akis__feed :deep(.dff-epic),
.akis__feed :deep(.dff-psn),
.akis__feed :deep(.dff-row) {
  width: 100%;
}

.akis__pager {
  margin-top: 1.25rem;
}

.akis__state,
.akis__empty {
  display: grid;
  justify-items: center;
  gap: 0.55rem;
  padding: 2.5rem 1rem;
  text-align: center;
  color: var(--akis-muted);
  border: 1px dashed rgba(255, 255, 255, 0.12);
  border-radius: 1rem;
  background: rgba(8, 12, 20, 0.45);
}

.akis__state--err {
  color: #fca5a5;
}

.akis__empty strong,
.akis__state strong {
  color: #fff;
  font-size: 1rem;
}

@media (max-width: 760px) {
  .akis__menu-btn {
    display: inline-flex;
  }

  .akis__nav-links {
    display: none;
  }
}
</style>
