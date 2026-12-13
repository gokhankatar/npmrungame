<script setup lang="ts">
import { getCountFromServer } from "firebase/firestore";
import store from "~/store/store";
import { useQuickAccess } from "~/composables/useQuickAccess";
import { useAppLocale } from "~/composables/useAppLocale";
import { useUserProfile } from "~/composables/useUserProfile";
import {
  gamesCollection,
  type UserGameListKey,
} from "~/utils/channelOwnerGames";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();
const _store = store();
const { user } = useUserProfile();
const { $firestore } = useNuxtApp();

const steamId = computed(() => String(user.value?.steamId || "").trim());
const youtubeChannelId = computed(() =>
  String(user.value?.youtubeChannelId || "").trim()
);
const youtubeLinked = computed(() => youtubeChannelId.value.startsWith("UC"));
const xboxLinked = computed(() =>
  Boolean(String(user.value?.xboxXuid || "").trim())
);

const steamLive = ref<{
  game: string | null;
  persona: string;
  avatar: string;
} | null>(null);

const youtubeDash = ref<{
  title: string;
  thumb: string | null;
  customUrl: string | null;
  subs: string | null;
  views: string | null;
  videos: string | null;
  hiddenSubs: boolean;
} | null>(null);

const xboxDash = computed(() => {
  if (!xboxLinked.value) return null;
  return {
    gamertag: String(user.value?.xboxGamertag || "Xbox").trim() || "Xbox",
    gamerpic: String(user.value?.xboxGamerpic || "").trim() || null,
    gamerscore:
      user.value?.xboxGamerscore != null &&
      Number.isFinite(Number(user.value.xboxGamerscore))
        ? Number(user.value.xboxGamerscore)
        : null,
  };
});

function formatDashCount(raw?: string | number | null) {
  if (raw == null || raw === "") return "—";
  const n = typeof raw === "number" ? raw : Number(String(raw));
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return m >= 10
      ? `${Math.round(m)}M`
      : `${m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (n >= 1000) {
    const k = n / 1000;
    return k >= 10
      ? `${Math.round(k)}K`
      : `${k.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return n.toLocaleString("tr-TR");
}

async function loadSteamLive() {
  if (!/^\d{17}$/.test(steamId.value)) {
    steamLive.value = null;
    return;
  }
  try {
    const res = await $fetch<{
      success: boolean;
      data: {
        personaname?: string;
        avatarfull?: string;
        gameextrainfo?: string;
      } | null;
    }>("/api/steam/player-summary", { query: { steamId: steamId.value } });
    steamLive.value = {
      game: res?.data?.gameextrainfo || null,
      persona: res?.data?.personaname || "",
      avatar: res?.data?.avatarfull || "",
    };
  } catch {
    steamLive.value = null;
  }
}

async function loadYoutubeDash() {
  if (!youtubeLinked.value) {
    youtubeDash.value = null;
    return;
  }
  try {
    const res = await $fetch<{
      data?: {
        title?: string | null;
        thumb?: string | null;
        customUrl?: string | null;
        statistics?: {
          subscriberCount?: string;
          viewCount?: string;
          videoCount?: string;
          hiddenSubscriberCount?: boolean;
        } | null;
      } | null;
    }>("/api/youtube/channel-stats", {
      query: { channelId: youtubeChannelId.value },
    });
    const d = res?.data;
    const s = d?.statistics;
    youtubeDash.value = {
      title:
        d?.title ||
        String(user.value?.youtubeTitle || "YouTube"),
      thumb: d?.thumb || String(user.value?.youtubeThumb || "") || null,
      customUrl:
        d?.customUrl ||
        String(user.value?.youtubeCustomUrl || "") ||
        null,
      subs: s?.hiddenSubscriberCount
        ? null
        : s?.subscriberCount ||
          String(user.value?.youtubeSubscriberCount || "") ||
          null,
      views:
        s?.viewCount || String(user.value?.youtubeViewCount || "") || null,
      videos:
        s?.videoCount || String(user.value?.youtubeVideoCount || "") || null,
      hiddenSubs: Boolean(s?.hiddenSubscriberCount),
    };
  } catch {
    youtubeDash.value = youtubeLinked.value
      ? {
          title: String(user.value?.youtubeTitle || "YouTube"),
          thumb: String(user.value?.youtubeThumb || "") || null,
          customUrl: String(user.value?.youtubeCustomUrl || "") || null,
          subs: String(user.value?.youtubeSubscriberCount || "") || null,
          views: String(user.value?.youtubeViewCount || "") || null,
          videos: String(user.value?.youtubeVideoCount || "") || null,
          hiddenSubs: false,
        }
      : null;
  }
}

useSeoMeta({
  title: "Panel | npmrungame",
  robots: "noindex, nofollow",
});

const counts = ref<Record<string, number>>({
  playing: 0,
  completed: 0,
  radar: 0,
  toPlay: 0,
  target2026: 0,
});
const loadingCounts = ref(true);

const collectionByPath: Record<string, UserGameListKey> = {
  "/dashboard/playing": "current_games",
  "/dashboard/completed": "completed_games",
  "/dashboard/radar": "upcoming_games",
  "/dashboard/to-play": "to_play_games",
  "/dashboard/target-2026": "target_2026_games",
};

const countKeyByPath: Record<string, keyof typeof counts.value> = {
  "/dashboard/playing": "playing",
  "/dashboard/completed": "completed",
  "/dashboard/radar": "radar",
  "/dashboard/to-play": "toPlay",
  "/dashboard/target-2026": "target2026",
};

/* Hızlı erişim: en çok ziyaret edilen sayfalar (boşluk varsayılanlarla dolar) */
const quickAccess = useQuickAccess();
/** En az bir sayfa 5+ kez açıldıysa başlık "sık ziyaret" olur */
const QUICK_FREQUENT_MIN = 5;
const quickIsFrequent = computed(() =>
  quickAccess.items.value.some((i) => i.visits >= QUICK_FREQUENT_MIN)
);
const cards = computed(() =>
  quickAccess.items.value.map((item) => ({
    ...item,
    isCollection: item.to in collectionByPath,
    count: counts.value[countKeyByPath[item.to]] ?? 0,
  }))
);

async function loadCounts() {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) {
    loadingCounts.value = false;
    return;
  }
  loadingCounts.value = true;
  try {
    const entries = Object.entries(collectionByPath);
    const results = await Promise.all(
      entries.map(async ([path, colName]) => {
        try {
          const snap = await getCountFromServer(
            gamesCollection($firestore, uid, colName)
          );
          return [path, snap.data().count] as const;
        } catch {
          return [path, 0] as const;
        }
      })
    );
    const next = { ...counts.value };
    for (const [path, n] of results) {
      const key = countKeyByPath[path];
      if (key) next[key] = n;
    }
    counts.value = next;
  } finally {
    loadingCounts.value = false;
  }
}

type YearCardShareMode = "download" | "x" | "whatsapp" | "instagram";

const periodSummaryRef = ref<{
  buildYearCard?: (mode?: YearCardShareMode) => Promise<void> | void;
} | null>(null);

function triggerYearCard(mode: YearCardShareMode = "download") {
  periodSummaryRef.value?.buildYearCard?.(mode);
}

onMounted(() => {
  void quickAccess.hydrate();
  loadCounts();
  loadSteamLive();
  loadYoutubeDash();
});
watch(steamId, () => loadSteamLive());
watch(youtubeChannelId, () => loadYoutubeDash());
</script>

<template>
  <div class="dash-home">
    <header class="dash-home__head">
      <div class="dash-home__head-row">
        <h1 class="dash-home__title">{{ tx("panel.nav.home") }}</h1>
        <v-menu location="bottom end" :offset="10">
          <template #activator="{ props: menuProps }">
            <button
              v-bind="menuProps"
              type="button"
              class="dash-home__share-btn"
            >
              <span class="dash-home__share-btn__glow" aria-hidden="true" />
              <span class="dash-home__share-btn__icon" aria-hidden="true">
                <v-icon icon="mdi-card-account-details-outline" size="20" />
              </span>
              <span class="dash-home__share-btn__copy">
                <small>{{ new Date().getFullYear() }}</small>
                <strong>{{ tx("panel.home.yearCardBtn") }}</strong>
              </span>
              <v-icon
                class="dash-home__share-btn__chev"
                icon="mdi-chevron-down"
                size="18"
              />
            </button>
          </template>
          <v-list
            density="comfortable"
            class="dash-home__share-menu"
            min-width="248"
          >
            <v-list-item
              class="dash-home__share-item"
              @click="triggerYearCard('download')"
            >
              <template #prepend>
                <span class="dash-home__share-ico dash-home__share-ico--dl">
                  <v-icon icon="mdi-download" size="18" />
                </span>
              </template>
              <v-list-item-title>{{
                tx("panel.home.yearCardDownload")
              }}</v-list-item-title>
            </v-list-item>
            <v-list-item
              class="dash-home__share-item"
              @click="triggerYearCard('x')"
            >
              <template #prepend>
                <span class="dash-home__share-ico dash-home__share-ico--x">
                  <v-icon icon="mdi-twitter" size="18" />
                </span>
              </template>
              <v-list-item-title>{{
                tx("panel.home.yearCardShareX")
              }}</v-list-item-title>
            </v-list-item>
            <v-list-item
              class="dash-home__share-item"
              @click="triggerYearCard('whatsapp')"
            >
              <template #prepend>
                <span class="dash-home__share-ico dash-home__share-ico--wa">
                  <v-icon icon="mdi-whatsapp" size="18" />
                </span>
              </template>
              <v-list-item-title>{{
                tx("panel.home.yearCardShareWa")
              }}</v-list-item-title>
            </v-list-item>
            <v-list-item
              class="dash-home__share-item"
              @click="triggerYearCard('instagram')"
            >
              <template #prepend>
                <span class="dash-home__share-ico dash-home__share-ico--ig">
                  <v-icon icon="mdi-instagram" size="18" />
                </span>
              </template>
              <v-list-item-title>{{
                tx("panel.home.yearCardShareIg")
              }}</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-menu>
      </div>
    </header>

    <PanelHomePlatformCards />

    <PanelMissedAchievements />

    <PanelLastAchievement />

    <PanelFriendsCard />

    <div class="dash-home__spotlight">
      <PanelSpotlight />
    </div>

    <PanelPeriodSummary ref="periodSummaryRef" />
    <PanelGoalsStreak />
    <PanelActivityFeed />

    <div v-if="steamLive || youtubeDash || xboxDash" class="dash-platform-row">
      <NuxtLink
        v-if="steamLive"
        to="/dashboard/platforms/steam"
        class="dash-steam-live"
        :class="{ 'dash-steam-live--on': !!steamLive.game }"
      >
        <img
          v-if="steamLive.avatar"
          :src="steamLive.avatar"
          alt=""
          class="dash-steam-live__av"
          referrerpolicy="no-referrer"
        />
        <div class="dash-steam-live__body">
          <small>{{ tx("panel.steam.dashLiveTitle") }}</small>
          <strong v-if="steamLive.game">
            <span class="dash-steam-live__dot" />
            {{ steamLive.game }}
          </strong>
          <strong v-else>{{ tx("panel.steam.dashLiveIdle") }}</strong>
        </div>
        <span class="dash-steam-live__cta">
          {{ tx("panel.steam.dashLiveCta") }}
          <v-icon icon="mdi-chevron-right" size="18" />
        </span>
      </NuxtLink>

      <NuxtLink
        v-if="youtubeDash"
        to="/dashboard/platforms/youtube"
        class="dash-yt"
      >
        <img
          v-if="youtubeDash.thumb"
          :src="youtubeDash.thumb"
          alt=""
          class="dash-yt__av"
          referrerpolicy="no-referrer"
        />
        <span v-else class="dash-yt__av dash-yt__av--fallback" aria-hidden="true">
          <v-icon icon="mdi-youtube" size="20" />
        </span>
        <div class="dash-yt__body">
          <small>{{ tx("panel.youtube.dashTitle") }}</small>
          <strong>{{ youtubeDash.title }}</strong>
          <div class="dash-yt__stats">
            <span>
              <v-icon icon="mdi-account-multiple" size="14" />
              {{
                youtubeDash.hiddenSubs
                  ? tx("panel.youtube.subsHidden")
                  : formatDashCount(youtubeDash.subs)
              }}
            </span>
            <span>
              <v-icon icon="mdi-eye" size="14" />
              {{ formatDashCount(youtubeDash.views) }}
            </span>
            <span>
              <v-icon icon="mdi-play-box-multiple" size="14" />
              {{ formatDashCount(youtubeDash.videos) }}
            </span>
          </div>
        </div>
        <span class="dash-yt__cta">
          {{ tx("panel.youtube.dashCta") }}
          <v-icon icon="mdi-chevron-right" size="18" />
        </span>
      </NuxtLink>

      <NuxtLink
        v-if="xboxDash"
        to="/dashboard/platforms/xbox"
        class="dash-xbox"
      >
        <img
          v-if="xboxDash.gamerpic"
          :src="xboxDash.gamerpic"
          alt=""
          class="dash-xbox__av"
          referrerpolicy="no-referrer"
        />
        <span v-else class="dash-xbox__av dash-xbox__av--fallback" aria-hidden="true">
          <v-icon icon="mdi-microsoft-xbox" size="20" />
        </span>
        <div class="dash-xbox__body">
          <small>{{ tx("panel.xbox.dashTitle") }}</small>
          <strong>{{ xboxDash.gamertag }}</strong>
          <div v-if="xboxDash.gamerscore != null" class="dash-xbox__stats">
            <span>
              <v-icon icon="mdi-trophy-outline" size="14" />
              {{ formatDashCount(xboxDash.gamerscore) }}
              {{ tx("panel.xbox.gamerscore") }}
            </span>
          </div>
        </div>
        <span class="dash-xbox__cta">
          {{ tx("panel.xbox.dashCta") }}
          <v-icon icon="mdi-chevron-right" size="18" />
        </span>
      </NuxtLink>
    </div>

    <h2 class="dash-home__section">{{ tx("panel.home.highlights") }}</h2>
    <PanelHomeHighlights />

    <h2 class="dash-home__section">
      {{
        tx(
          quickIsFrequent
            ? "panel.home.frequentPages"
            : "panel.home.collections"
        )
      }}
    </h2>

    <v-row dense class="dash-home__grid">
      <v-col
        v-for="card in cards"
        :key="card.to"
        cols="12"
        sm="6"
        md="4"
      >
        <NuxtLink :to="card.to!" class="dash-card">
          <div class="dash-card__icon">
            <v-icon :icon="card.icon" size="22" />
          </div>
          <div class="dash-card__body">
            <h3>{{ tx(card.titleKey) }}</h3>
            <div class="dash-card__meta">
              <p v-if="card.isCollection">
                <template v-if="loadingCounts">…</template>
                <template v-else
                  >{{ card.count }} {{ tx("panel.home.games") }}</template
                >
              </p>
              <p v-else>
                {{ card.groupKey ? tx(card.groupKey) : tx("panel.home.quickOpen") }}
              </p>
              <span v-if="card.visits > 0" class="dash-card__visits">
                <v-icon icon="mdi-eye-outline" size="12" />
                {{ tx("panel.home.visits").replace("{n}", String(card.visits)) }}
              </span>
            </div>
          </div>
          <v-icon
            icon="mdi-chevron-right"
            size="20"
            class="dash-card__chevron"
          />
        </NuxtLink>
      </v-col>
    </v-row>

  </div>
</template>

<style scoped>
.dash-home {
  width: 100%;
  max-width: min(72rem, 100%);
  margin: 0 auto;
  padding: 0.35rem 0 2rem;
  box-sizing: border-box;
  min-width: 0;
  overflow-x: clip;
}

.dash-home__head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 1.25rem;
  flex-wrap: wrap;
}

@media (max-width: 520px) {
  .dash-home__head-row {
    flex-direction: column;
    align-items: stretch;
  }

  .dash-home__share-btn {
    width: 100%;
    justify-content: flex-start;
  }

  /* Ok ikonu satırın en sağında (append) dursun */
  .dash-home__share-btn__copy {
    flex: 1 1 auto;
  }

  .dash-home__share-btn__chev {
    margin-left: auto;
    flex-shrink: 0;
  }
}

.dash-home__title {
  margin: 0;
  font-size: clamp(1.35rem, 2.5vw, 1.85rem);
  font-weight: 750;
  letter-spacing: -0.02em;
}

.dash-home__share-btn {
  --share-accent: #69f0ae;
  position: relative;
  isolation: isolate;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.7rem;
  min-height: 3.05rem;
  padding: 0.45rem 0.85rem 0.45rem 0.5rem;
  border: 1px solid rgba(105, 240, 174, 0.42);
  border-radius: 1rem;
  background:
    linear-gradient(135deg, rgba(105, 240, 174, 0.18), rgba(79, 195, 247, 0.08) 55%, rgba(12, 18, 32, 0.92)),
    #0a1220;
  color: #ecfdf5;
  box-shadow:
    0 0 0 1px rgba(105, 240, 174, 0.08) inset,
    0 12px 28px rgba(0, 0, 0, 0.28);
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color 0.2s ease,
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.dash-home__share-btn:hover {
  border-color: rgba(105, 240, 174, 0.72);
  transform: translateY(-1px);
  box-shadow:
    0 0 0 1px rgba(105, 240, 174, 0.14) inset,
    0 16px 34px rgba(0, 0, 0, 0.34),
    0 0 28px rgba(105, 240, 174, 0.16);
}

.dash-home__share-btn:active {
  transform: translateY(0);
}

.dash-home__share-btn__glow {
  position: absolute;
  inset: -40% -20% auto;
  height: 70%;
  background: radial-gradient(
    ellipse at center,
    rgba(105, 240, 174, 0.28),
    transparent 70%
  );
  pointer-events: none;
  z-index: 0;
  animation: dash-share-glow 3.2s ease-in-out infinite;
}

.dash-home__share-btn__icon {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  width: 2.15rem;
  height: 2.15rem;
  border-radius: 0.75rem;
  background: linear-gradient(160deg, #69f0ae, #1de9b6 55%, #00bfa5);
  color: #04120a;
  box-shadow: 0 6px 16px rgba(105, 240, 174, 0.35);
}

.dash-home__share-btn__copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.05rem;
  min-width: 0;
  text-align: left;
}

.dash-home__share-btn__copy small {
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: rgba(185, 246, 202, 0.78);
}

.dash-home__share-btn__copy strong {
  font-size: 0.86rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.15;
  white-space: nowrap;
}

.dash-home__share-btn__chev {
  position: relative;
  z-index: 1;
  color: rgba(185, 246, 202, 0.85);
  opacity: 0.9;
}

.dash-home__share-menu {
  margin-top: 0.15rem;
  padding: 0.35rem !important;
  border: 1px solid rgba(105, 240, 174, 0.18) !important;
  border-radius: 0.95rem !important;
  background:
    linear-gradient(180deg, rgba(105, 240, 174, 0.06), transparent 40%),
    #0b1220 !important;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45) !important;
}

.dash-home__share-item {
  border-radius: 0.7rem !important;
  min-height: 2.55rem !important;
}

.dash-home__share-item :deep(.v-list-item-title) {
  font-size: 0.86rem;
  font-weight: 700;
}

.dash-home__share-ico {
  display: inline-grid;
  place-items: center;
  width: 1.85rem;
  height: 1.85rem;
  margin-inline-end: 0.55rem;
  border-radius: 0.55rem;
  color: #ecfdf5;
}

.dash-home__share-ico--dl {
  background: rgba(105, 240, 174, 0.18);
  color: #69f0ae;
}

.dash-home__share-ico--x {
  background: rgba(148, 163, 184, 0.18);
  color: #e2e8f0;
}

.dash-home__share-ico--wa {
  background: rgba(37, 211, 102, 0.18);
  color: #25d366;
}

.dash-home__share-ico--ig {
  background: rgba(225, 48, 108, 0.18);
  color: #f77737;
}

@keyframes dash-share-glow {
  0%,
  100% {
    opacity: 0.55;
    transform: translateY(0);
  }
  50% {
    opacity: 1;
    transform: translateY(4px);
  }
}

.dash-home__spotlight {
  margin-top: 1.25rem;
}

.dash-platform-row {
  margin-top: 1rem;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

@media (max-width: 800px) {
  .dash-platform-row {
    grid-template-columns: 1fr;
  }
}

.dash-steam-live {
  margin-top: 0;
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 14px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.1));
  background: var(--panel-card, #0c1220);
  text-decoration: none;
  color: inherit;
  box-shadow: var(--panel-card-shadow, none);
}
.dash-steam-live--on {
  border-color: color-mix(in srgb, var(--panel-accent, #69f0ae) 40%, transparent);
}
.dash-steam-live__av {
  width: 42px;
  height: 42px;
  border-radius: 999px;
  object-fit: cover;
}
.dash-steam-live__body {
  flex: 1;
  min-width: 0;
}
.dash-steam-live__body small {
  display: block;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.dash-steam-live__body strong {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.95rem;
  font-weight: 750;
}
.dash-steam-live__dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #22c55e;
  box-shadow: 0 0 0 3px rgb(34 197 94 / 0.25);
}
.dash-steam-live__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--panel-accent, #69f0ae);
}

.dash-yt {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.85rem 1rem;
  border-radius: 14px;
  border: 1px solid rgba(255, 82, 82, 0.28);
  background:
    radial-gradient(ellipse 80% 120% at 0% 0%, rgba(255, 82, 82, 0.14), transparent 55%),
    var(--panel-card, #0c1220);
  text-decoration: none;
  color: inherit;
  box-shadow: var(--panel-card-shadow, none);
}

.dash-yt__av {
  width: 42px;
  height: 42px;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.12);
  flex-shrink: 0;
}

.dash-yt__av--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 82, 82, 0.18);
  color: #ff8a80;
}

.dash-yt__body {
  flex: 1;
  min-width: 0;
}

.dash-yt__body small {
  display: block;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #ff8a80;
}

.dash-yt__body strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 750;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dash-yt__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem 0.85rem;
  margin-top: 0.25rem;
}

.dash-yt__stats span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

.dash-yt__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: #ff8a80;
  flex-shrink: 0;
}

.dash-xbox {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1 1 16rem;
  min-width: 0;
  padding: 0.85rem 1rem;
  border-radius: 1rem;
  border: 1px solid rgba(16, 124, 16, 0.35);
  background:
    radial-gradient(120% 90% at 0% 0%, rgba(16, 124, 16, 0.18), transparent 55%),
    var(--panel-card, #0c1220);
  text-decoration: none;
  color: inherit;
}

.dash-xbox__av {
  width: 42px;
  height: 42px;
  border-radius: 0.65rem;
  object-fit: cover;
  border: 1px solid rgba(255, 255, 255, 0.12);
  flex-shrink: 0;
}

.dash-xbox__av--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 124, 16, 0.2);
  color: #9ae69a;
}

.dash-xbox__body {
  flex: 1;
  min-width: 0;
}

.dash-xbox__body small {
  display: block;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #9ae69a;
}

.dash-xbox__body strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 750;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dash-xbox__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem 0.85rem;
  margin-top: 0.25rem;
}

.dash-xbox__stats span {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--panel-muted, #94a3b8);
}

.dash-xbox__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: #9ae69a;
  flex-shrink: 0;
}

.dash-home__section {
  margin: 1.55rem 0 0.85rem;
  font-size: 0.95rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.dash-home__grid {
  margin: 0;
}

.dash-card {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  height: 100%;
  min-height: 4.6rem;
  padding: 1rem 1.05rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(255 255 255 / 0.08));
  background: var(--panel-card, rgb(12 18 32 / 0.85));
  color: inherit;
  text-decoration: none;
  box-shadow: var(--panel-card-shadow, none);
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease,
    transform 0.15s ease;
}

.dash-card:hover {
  border-color: rgb(105 240 174 / 0.35);
  transform: translateY(-1px);
}

.dash-card__icon {
  display: inline-flex;
  width: 2.5rem;
  height: 2.5rem;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 0.75rem;
  background: var(--panel-icon-bg, rgb(105 240 174 / 0.12));
  color: var(--panel-accent, #69f0ae);
}

.dash-card__body {
  flex: 1;
  min-width: 0;
}

.dash-card__body h3 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 650;
}

.dash-card__body p {
  margin: 0;
  font-size: 0.8rem;
  color: #94a3b8;
}

.dash-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  margin-top: 0.2rem;
}

.dash-card__visits {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.05rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 750;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  color: var(--panel-accent, #69f0ae);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--panel-accent, #69f0ae) 28%, transparent);
}

.dash-card__chevron {
  color: #64748b;
}
</style>
