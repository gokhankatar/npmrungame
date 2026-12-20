<script setup lang="ts">
import { sharedFetch } from "~/utils/common/sharedFetch";
import { getCountFromServer } from "firebase/firestore";
import store from "~/store/store";
import { useQuickAccess } from "~/composables/panel/useQuickAccess";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { useUserProfile } from "~/composables/auth/useUserProfile";
import {
  gamesCollection,
  type UserGameListKey,
} from "~/utils/games/channelOwnerGames";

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
  return n.toLocaleString(dateLocale());
}

async function loadSteamLive() {
  if (!/^\d{17}$/.test(steamId.value)) {
    steamLive.value = null;
    return;
  }
  try {
    const res = await sharedFetch<{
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
  target2026: 0,
});
const loadingCounts = ref(true);

const collectionByPath: Record<string, UserGameListKey> = {
  "/dashboard/playing": "current_games",
  "/dashboard/completed": "completed_games",
  "/dashboard/radar": "upcoming_games",
  "/dashboard/target-2026": "target_2026_games",
};

const countKeyByPath: Record<string, keyof typeof counts.value> = {
  "/dashboard/playing": "playing",
  "/dashboard/completed": "completed",
  "/dashboard/radar": "radar",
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
    <h1 class="sr-only">{{ tx("panel.nav.home") }}</h1>

    <PanelLiveNow />

    <PanelHomePlatformCards />

    <PanelQuizCard />

    <PanelMissedAchievements />

    <PanelLastAchievement />

    <div class="dash-home__spotlight">
      <PanelSpotlight />
    </div>

    <PanelPeriodSummary />
    <PanelGoalsStreak />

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
  max-width: min(max(72rem * var(--wide-k, 1), var(--wide-min, 0px)), 100%);
  margin: 0 auto;
  padding: 0.35rem 0 2rem;
  box-sizing: border-box;
  min-width: 0;
  overflow-x: clip;
}

.dash-home__spotlight {
  margin: 1.25rem 0 1.75rem;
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
  border: 1px solid rgb(var(--ink) / 0.12);
  flex-shrink: 0;
}

.dash-yt__av--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 82, 82, 0.18);
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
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
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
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
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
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
  border: 1px solid rgb(var(--ink) / 0.12);
  flex-shrink: 0;
}

.dash-xbox__av--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(16, 124, 16, 0.2);
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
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
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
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
  color: color-mix(in oklab, #9ae69a var(--ck), #137420);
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
  border-color: color-mix(in srgb, rgb(105 240 174 / 0.35) var(--gk), rgb(37 99 235 / 0.35));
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
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}
</style>
