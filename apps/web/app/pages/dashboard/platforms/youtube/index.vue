<script setup lang="ts">
import PlatformConnectHero from "~/components/platforms/PlatformConnectHero.vue";
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  Timestamp,
} from "~/data/docs";
import store from "~/store/store";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const { tx } = useAppLocale();
const _store = store();
const { $db } = useNuxtApp();

useSeoMeta({
  title: () => `${tx("panel.youtube.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

type ChannelStats = {
  channelId?: string;
  title?: string | null;
  customUrl?: string | null;
  thumb?: string | null;
  url?: string | null;
  statistics?: {
    subscriberCount?: string;
    viewCount?: string;
    videoCount?: string;
    hiddenSubscriberCount?: boolean;
  } | null;
};

type YtVideo = {
  id: string;
  title: string;
  thumb: string;
  url: string;
};

type SubFeedItem = {
  channelId: string;
  title: string;
  customUrl: string | null;
  thumb: string | null;
  url: string;
  subscriberCount: string | null;
  hiddenSubscriberCount: boolean;
  viewCount: string | null;
  videoCount: string | null;
  latestVideo: {
    id: string;
    title: string;
    thumb: string;
    url: string;
    publishedAt: string | null;
  } | null;
  live: {
    videoId: string;
    title: string;
    thumb: string;
    url: string;
  } | null;
};

const user = computed(() => _store.user as Record<string, any> | null);
const channelId = computed(() =>
  String(user.value?.youtubeChannelId || "").trim()
);
const linked = computed(() => channelId.value.startsWith("UC"));
const isOwner = computed(() => isChannelOwner(String(user.value?.uid || "")));

const hubTab = ref<"mine" | "following">("mine");
const loading = ref(false);
const errorMsg = ref("");
const channel = ref<ChannelStats | null>(null);
const videos = ref<YtVideo[]>([]);
const videoTab = ref<"popular" | "recent">("popular");
const avatarBroken = ref(false);

const followingLoading = ref(false);
const followingError = ref("");
const followingItems = ref<SubFeedItem[]>([]);
const followingLiveCount = ref(0);
const followingLoaded = ref(false);

type ChannelInsights = {
  channelAgeDays?: number | null;
  statistics?: {
    subscriberCount?: number | null;
    hiddenSubscriberCount?: boolean;
    viewCount?: number;
    videoCount?: number;
  };
  ratios?: {
    viewsPerSubscriber?: number | null;
    viewsPerVideo?: number | null;
    subscribersPerVideo?: number | null;
    viewsPerDay?: number | null;
    subscribersPerDay?: number | null;
    recentAvgViews?: number | null;
    recentViewsShare?: number | null;
  };
  recentVideos?: Array<{
    id: string;
    title: string;
    thumb: string;
    url: string;
    viewCount: number;
  }>;
};

type YtSnapshot = {
  date: string;
  subscriberCount: number | null;
  viewCount: number;
  videoCount: number;
};

const insights = ref<ChannelInsights | null>(null);
const snapshots = ref<YtSnapshot[]>([]);

function markAvatarBroken() {
  avatarBroken.value = true;
}

const avatarUrl = computed(() => {
  if (avatarBroken.value) return "";
  return String(channel.value?.thumb || user.value?.youtubeThumb || "").trim();
});

const avatarLetter = computed(() => {
  const title = String(
    channel.value?.title || user.value?.youtubeTitle || "Y"
  ).trim();
  return (title.charAt(0) || "Y").toUpperCase();
});

function connectYoutube() {
  const uid = String(user.value?.uid || "").trim();
  if (!uid) return;
  window.location.href = `/api/youtube/oauth/start?uid=${encodeURIComponent(uid)}`;
}

function formatCount(raw?: string | number | null) {
  if (raw == null || raw === "") return "—";
  const n = typeof raw === "number" ? raw : Number(String(raw));
  if (!Number.isFinite(n)) return "—";
  if (n >= 1_000_000) {
    const m = n / 1_000_000;
    return m >= 10 ? `${Math.round(m)}M` : `${m.toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (n >= 1000) {
    const k = n / 1000;
    return k >= 10 ? `${Math.round(k)}K` : `${k.toFixed(1).replace(/\.0$/, "")}K`;
  }
  return n.toLocaleString(dateLocale());
}

const stats = computed(() => {
  const s = channel.value?.statistics;
  return [
    {
      label: tx("panel.youtube.subs"),
      value: s?.hiddenSubscriberCount
        ? tx("panel.youtube.subsHidden")
        : formatCount(s?.subscriberCount),
      icon: "mdi-account-multiple",
    },
    {
      label: tx("panel.youtube.views"),
      value: formatCount(s?.viewCount),
      icon: "mdi-eye",
    },
    {
      label: tx("panel.youtube.videos"),
      value: formatCount(s?.videoCount),
      icon: "mdi-play-box-multiple",
    },
  ];
});

function formatRatio(raw?: number | null, digits = 1) {
  if (raw == null || !Number.isFinite(raw)) return "—";
  if (raw >= 1000) return formatCount(Math.round(raw));
  return raw.toLocaleString(dateLocale(), {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0,
  });
}

function formatDelta(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : "";
  return `${sign}${formatCount(Math.round(n))}`;
}

/** Gösterge dolumu: hedefe göre 0–100 (mutlak “iyi/kötü” değil, görsel tempo). */
function gaugePct(value: number | null | undefined, target: number) {
  if (value == null || !Number.isFinite(value) || target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((value / target) * 100)));
}

function gaugeTone(pct: number): "low" | "mid" | "high" {
  if (pct >= 70) return "high";
  if (pct >= 35) return "mid";
  return "low";
}

const GAUGE_R = 42;
const GAUGE_C = 2 * Math.PI * GAUGE_R;

const ratioCards = computed(() => {
  const r = insights.value?.ratios;
  const rows = [
    {
      key: "vps",
      label: tx("panel.youtube.ratio.viewsPerSub"),
      value: formatRatio(r?.viewsPerSubscriber),
      hint: tx("panel.youtube.ratio.viewsPerSubHint"),
      pct: gaugePct(r?.viewsPerSubscriber, 80),
      icon: "mdi-eye",
    },
    {
      key: "vpv",
      label: tx("panel.youtube.ratio.viewsPerVideo"),
      value: formatRatio(r?.viewsPerVideo),
      hint: tx("panel.youtube.ratio.viewsPerVideoHint"),
      pct: gaugePct(r?.viewsPerVideo, 200),
      icon: "mdi-play-circle-outline",
    },
    {
      key: "recent",
      label: tx("panel.youtube.ratio.recentAvg"),
      value: formatCount(
        r?.recentAvgViews != null ? Math.round(r.recentAvgViews) : null
      ),
      hint: tx("panel.youtube.ratio.recentAvgHint"),
      pct: gaugePct(r?.recentAvgViews, 150),
      icon: "mdi-chart-bar",
    },
    {
      key: "vpd",
      label: tx("panel.youtube.ratio.viewsPerDay"),
      value: formatRatio(r?.viewsPerDay),
      hint: tx("panel.youtube.ratio.viewsPerDayHint"),
      pct: gaugePct(r?.viewsPerDay, 120),
      icon: "mdi-calendar-month",
    },
  ];
  return rows.map((row) => ({
    ...row,
    tone: gaugeTone(row.pct),
    dashOffset: GAUGE_C * (1 - row.pct / 100),
  }));
});

const growth = computed(() => {
  const rows = snapshots.value;
  if (rows.length < 2) {
    return {
      ready: false,
      subsDelta: null as number | null,
      viewsDelta: null as number | null,
      videosDelta: null as number | null,
      fromDate: null as string | null,
      toDate: null as string | null,
      bars: [] as Array<{ date: string; h: number; views: number }>,
    };
  }
  const first = rows[0]!;
  const last = rows[rows.length - 1]!;
  const maxViews = Math.max(...rows.map((r) => r.viewCount || 0), 1);
  return {
    ready: true,
    subsDelta:
      first.subscriberCount != null && last.subscriberCount != null
        ? last.subscriberCount - first.subscriberCount
        : null,
    viewsDelta: last.viewCount - first.viewCount,
    videosDelta: last.videoCount - first.videoCount,
    fromDate: first.date,
    toDate: last.date,
    bars: rows.map((r) => ({
      date: r.date,
      views: r.viewCount,
      h: Math.max(8, Math.round((r.viewCount / maxViews) * 100)),
    })),
  };
});

function todayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function loadSnapshots() {
  const uid = String(user.value?.uid || "").trim();
  if (!uid || !$db) {
    snapshots.value = [];
    return;
  }
  try {
    const col = collection(
      $db,
      "registered_users",
      uid,
      "youtube_stats_snapshots"
    );
    const snap = await getDocs(
      query(col, orderBy("date", "asc"), limit(120))
    );
    snapshots.value = snap.docs.map((d) => {
      const data = d.data() as YtSnapshot;
      return {
        date: String(data.date || d.id),
        subscriberCount:
          data.subscriberCount == null ? null : Number(data.subscriberCount),
        viewCount: Number(data.viewCount || 0),
        videoCount: Number(data.videoCount || 0),
      };
    });
  } catch (e) {
    console.error("youtube snapshots:", e);
    snapshots.value = [];
  }
}

async function saveTodaySnapshot(payload: {
  subscriberCount: number | null;
  viewCount: number;
  videoCount: number;
}) {
  const uid = String(user.value?.uid || "").trim();
  if (!uid || !$db) return;
  const date = todayKey();
  try {
    await setDoc(
      doc($db, "registered_users", uid, "youtube_stats_snapshots", date),
      {
        date,
        channelId: channelId.value,
        subscriberCount: payload.subscriberCount,
        viewCount: payload.viewCount,
        videoCount: payload.videoCount,
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );
  } catch (e) {
    console.error("youtube snapshot save:", e);
  }
}

async function loadAll(opts?: { fresh?: boolean }) {
  if (!linked.value) return;
  loading.value = true;
  errorMsg.value = "";
  try {
    // Tek istek ≈ 3 kota (eski 4 paralel search ~300 kota → günlük 429)
    const hubRes = await $fetch<{
      data?: {
        channel?: ChannelStats;
        insights?: ChannelInsights | null;
        popularVideos?: YtVideo[];
        recentVideos?: YtVideo[];
      };
    }>("/api/youtube/channel-hub", {
      query: {
        channelId: channelId.value,
        maxResults: 9,
        ...(opts?.fresh ? { fresh: "1" } : {}),
      },
    });

    const hub = hubRes.data;
    avatarBroken.value = false;
    channel.value = hub?.channel || {
      channelId: channelId.value,
      title: user.value?.youtubeTitle,
      thumb: user.value?.youtubeThumb,
      customUrl: user.value?.youtubeCustomUrl,
    };
    insights.value = hub?.insights || null;

    const popular = hub?.popularVideos || [];
    const recent = hub?.recentVideos || [];
    (loadAll as any)._popular = popular;
    (loadAll as any)._recent = recent;
    videos.value =
      videoTab.value === "recent" ? recent : popular;

    const st = insights.value?.statistics;
    if (st) {
      await saveTodaySnapshot({
        subscriberCount: st.hiddenSubscriberCount
          ? null
          : st.subscriberCount ?? null,
        viewCount: Number(st.viewCount || 0),
        videoCount: Number(st.videoCount || 0),
      });
      await loadSnapshots();
    }
  } catch (e: any) {
    const code = e?.data?.code || "";
    const status = Number(e?.statusCode || e?.status || 0);
    const raw = String(e?.data?.message || e?.message || "");
    const isQuota =
      code === "youtube_quota" ||
      status === 429 ||
      raw.toLowerCase().includes("quota");
    const isMissingChannel =
      code === "youtube_channel_missing" ||
      status === 422 ||
      raw.toLowerCase().includes("channelid");
    errorMsg.value = isQuota
      ? tx("panel.youtube.quotaFail")
      : isMissingChannel
        ? tx("panel.youtube.channelMissing")
        : e?.data?.message || e?.message || tx("panel.youtube.loadFail");
  } finally {
    loading.value = false;
  }
}

watch(videoTab, (tab) => {
  const popular = (loadAll as any)._popular as YtVideo[] | undefined;
  const recent = (loadAll as any)._recent as YtVideo[] | undefined;
  if (tab === "recent" && recent) videos.value = recent;
  else if (tab === "popular" && popular) videos.value = popular;
});

async function applyRefreshedToken(refreshed?: {
  accessToken: string;
  expiresAt: number;
} | null) {
  if (!refreshed?.accessToken || !user.value?.uid) return;
  _store.setUser({
    ..._store.user,
    youtubeAccessToken: refreshed.accessToken,
    youtubeTokenExpiresAt: refreshed.expiresAt,
  });
}

async function loadFollowing(force = false) {
  if (!linked.value) return;
  if (followingLoaded.value && !force) return;

  const accessToken = String(user.value?.youtubeAccessToken || "").trim();
  if (!accessToken) {
    followingError.value = tx("panel.youtube.followingNeedReconnect");
    return;
  }

  followingLoading.value = true;
  followingError.value = "";
  try {
    const idToken = await useNuxtApp().$auth?.currentUser?.getIdToken?.();
    const res = await $fetch<{
      data?: { items?: SubFeedItem[]; liveCount?: number };
      refreshedToken?: { accessToken: string; expiresAt: number } | null;
    }>("/api/youtube/subscriptions-feed", {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken || ""}` },
      body: {
        accessToken,
        refreshToken: user.value?.youtubeRefreshToken || null,
        max: 36,
      },
    });
    await applyRefreshedToken(res.refreshedToken);
    followingItems.value = res.data?.items || [];
    followingLiveCount.value = res.data?.liveCount || 0;
    followingLoaded.value = true;
  } catch (e: any) {
    followingError.value =
      e?.data?.message || e?.message || tx("panel.youtube.followingFail");
  } finally {
    followingLoading.value = false;
  }
}

function refreshHub() {
  if (hubTab.value === "following") loadFollowing(true);
  else loadAll({ fresh: true });
}

watch(hubTab, (tab) => {
  if (tab === "following") loadFollowing();
});

watch(
  channelId,
  () => {
    avatarBroken.value = false;
    followingLoaded.value = false;
    followingItems.value = [];
    if (linked.value) loadAll();
  },
  { immediate: true }
);
</script>

<template>
  <div class="ythub">
    <header class="ythub__head">
      <div v-if="linked">
        <p class="ythub__eyebrow">{{ tt("Platformlar") }}</p>
        <h1 class="ythub__title">{{ tx("panel.youtube.title") }}</h1>
      </div>
      <h1 v-else class="sr-only">{{ tx("panel.youtube.title") }}</h1>
    </header>

    <div v-if="linked" class="ythub__tabsrow">
      <div class="ythub__hub-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        :aria-selected="hubTab === 'mine'"
        :class="{ 'ythub__hub-tab--on': hubTab === 'mine' }"
        @click="hubTab = 'mine'"
      >
        {{ tx("panel.youtube.tabMine") }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="hubTab === 'following'"
        :class="{ 'ythub__hub-tab--on': hubTab === 'following' }"
        @click="hubTab = 'following'"
      >
        {{ tx("panel.youtube.tabFollowing") }}
        <span v-if="followingLiveCount > 0" class="ythub__live-pill">
          {{ followingLiveCount }} {{ tx("panel.youtube.liveShort") }}
        </span>
      </button>
      </div>

      <div class="ythub__head-actions">
        <NuxtLink
          v-if="isOwner"
          to="/dashboard/platforms/youtube/chapters"
          class="ythub__chapters-btn"
        >
          <span class="ythub__chapters-shine" aria-hidden="true" />
          <v-icon icon="mdi-star-four-points" size="18" class="ythub__chapters-star" />
          <span class="ythub__chapters-label">{{ tt("Otomasyon") }}</span>
        </NuxtLink>
        <button
          type="button"
          class="ythub__refresh"
          :disabled="loading || followingLoading"
          @click="refreshHub"
        >
          <v-icon icon="mdi-refresh" size="18" />
          {{ tx("panel.youtube.refresh") }}
        </button>
      </div>
    </div>

    <PlatformConnectHero
      v-if="!linked"
      platform="youtube"
      :title="tx('panel.youtube.connectCta')"
      :description="tx('panel.youtube.connectHint')"
      :cta-text="tx('panel.account.youtube.connect')"
      @cta="connectYoutube"
    />

    <template v-else-if="hubTab === 'following'">
      <div v-if="followingLoading && !followingItems.length" class="ythub__state">
        <v-progress-circular indeterminate color="#ff5252" size="36" width="3" />
        <span>{{ tx("panel.youtube.followingLoading") }}</span>
      </div>
      <p v-else-if="followingError" class="ythub__error">{{ followingError }}</p>
      <template v-else>
        <p class="ythub__follow-lead">{{ tx("panel.youtube.followingLead") }}</p>
        <div v-if="!followingItems.length" class="ythub__state ythub__state--sm">
          {{ tx("panel.youtube.followingEmpty") }}
        </div>
        <div v-else class="ythub__follow-list">
          <article
            v-for="item in followingItems"
            :key="item.channelId"
            class="ythub__follow"
            :class="{ 'ythub__follow--live': !!item.live }"
          >
            <a
              :href="item.url"
              target="_blank"
              rel="noopener noreferrer"
              class="ythub__follow-channel"
            >
              <img
                v-if="item.thumb"
                :src="item.thumb"
                alt=""
                class="ythub__follow-av"
                referrerpolicy="no-referrer"
              />
              <span v-else class="ythub__follow-av ythub__av--fallback">{{
                (item.title || "Y").charAt(0).toUpperCase()
              }}</span>
              <div class="ythub__follow-meta">
                <strong>{{ item.title }}</strong>
                <small>
                  {{
                    item.hiddenSubscriberCount
                      ? tx("panel.youtube.subsHidden")
                      : `${formatCount(item.subscriberCount)} ${tx("panel.youtube.subs")}`
                  }}
                </small>
              </div>
              <span v-if="item.live" class="ythub__live-badge">
                <span class="ythub__live-dot" />
                {{ tx("panel.youtube.liveNow") }}
              </span>
            </a>

            <a
              v-if="item.live"
              :href="item.live.url"
              target="_blank"
              rel="noopener noreferrer"
              class="ythub__follow-video ythub__follow-video--live"
            >
              <span class="ythub__thumb">
                <img
                  :src="item.live.thumb"
                  :alt="item.live.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
              </span>
              <span class="ythub__vtitle">{{ item.live.title }}</span>
            </a>
            <a
              v-else-if="item.latestVideo"
              :href="item.latestVideo.url"
              target="_blank"
              rel="noopener noreferrer"
              class="ythub__follow-video"
            >
              <span class="ythub__thumb">
                <img
                  :src="item.latestVideo.thumb"
                  :alt="item.latestVideo.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
              </span>
              <span class="ythub__vtitle">{{ item.latestVideo.title }}</span>
            </a>
          </article>
        </div>
      </template>
    </template>

    <template v-else>
      <div v-if="loading && !channel" class="ythub__state">
        <v-progress-circular indeterminate color="#ff5252" size="36" width="3" />
        <span>{{ tx("panel.youtube.loading") }}</span>
      </div>

      <p v-else-if="errorMsg" class="ythub__error">{{ errorMsg }}</p>

      <template v-else>
        <section class="ythub__banner">
          <img
            v-if="avatarUrl"
            :key="avatarUrl"
            :src="avatarUrl"
            alt=""
            class="ythub__av"
            referrerpolicy="no-referrer"
            @error="markAvatarBroken"
          />
          <span v-else class="ythub__av ythub__av--fallback" aria-hidden="true">
            {{ avatarLetter }}
          </span>
          <div class="ythub__banner-meta">
            <h2>{{ channel?.title || user?.youtubeTitle || "YouTube" }}</h2>
            <p v-if="channel?.customUrl || user?.youtubeCustomUrl">
              {{ channel?.customUrl || user?.youtubeCustomUrl }}
            </p>
            <a
              v-if="channel?.url"
              :href="channel.url"
              target="_blank"
              rel="noopener noreferrer"
              class="ythub__ext"
            >
              <v-icon icon="mdi-open-in-new" size="16" />
              {{ tx("panel.youtube.openChannel") }}
            </a>
          </div>
        </section>

        <section class="ythub__stats">
          <article v-for="s in stats" :key="s.label" class="ythub__stat">
            <span class="ythub__stat-ico">
              <v-icon :icon="s.icon" size="18" />
            </span>
            <div>
              <small>{{ s.label }}</small>
              <strong>{{ s.value }}</strong>
            </div>
          </article>
        </section>

        <section class="ythub__insights">
          <div class="ythub__videos-head">
            <h3>{{ tx("panel.youtube.insightsTitle") }}</h3>
            <small v-if="insights?.channelAgeDays" class="ythub__age">
              {{
                tx("panel.youtube.channelAge").replace(
                  "{n}",
                  String(insights.channelAgeDays)
                )
              }}
            </small>
          </div>
          <p class="ythub__follow-lead">{{ tx("panel.youtube.insightsLead") }}</p>

          <div class="ythub__ratio-grid">
            <article
              v-for="r in ratioCards"
              :key="r.key"
              class="ythub__gauge"
              :class="`ythub__gauge--${r.tone}`"
            >
              <div class="ythub__gauge-ring" aria-hidden="true">
                <svg viewBox="0 0 100 100">
                  <circle class="ythub__gauge-track" cx="50" cy="50" :r="GAUGE_R" />
                  <circle
                    class="ythub__gauge-arc"
                    cx="50"
                    cy="50"
                    :r="GAUGE_R"
                    :stroke-dasharray="GAUGE_C"
                    :stroke-dashoffset="r.dashOffset"
                  />
                </svg>
                <div class="ythub__gauge-core">
                  <v-icon :icon="r.icon" size="18" class="ythub__gauge-ico" />
                  <strong>{{ r.value }}</strong>
                </div>
              </div>
              <small>{{ r.label }}</small>
              <span>{{ r.hint }}</span>
              <em>{{ r.pct }}%</em>
            </article>
          </div>

          <div class="ythub__growth">
            <div class="ythub__growth-head">
              <h4>{{ tx("panel.youtube.growthTitle") }}</h4>
              <small v-if="growth.ready">
                {{ growth.fromDate }} → {{ growth.toDate }}
              </small>
            </div>

            <p v-if="!growth.ready" class="ythub__growth-empty">
              {{ tx("panel.youtube.growthNeedHistory") }}
            </p>
            <template v-else>
              <div class="ythub__growth-deltas">
                <div>
                  <small>{{ tx("panel.youtube.subs") }}</small>
                  <strong
                    :class="{
                      'ythub__delta--up': (growth.subsDelta || 0) > 0,
                      'ythub__delta--down': (growth.subsDelta || 0) < 0,
                    }"
                  >
                    {{ formatDelta(growth.subsDelta) }}
                  </strong>
                </div>
                <div>
                  <small>{{ tx("panel.youtube.views") }}</small>
                  <strong
                    :class="{
                      'ythub__delta--up': (growth.viewsDelta || 0) > 0,
                      'ythub__delta--down': (growth.viewsDelta || 0) < 0,
                    }"
                  >
                    {{ formatDelta(growth.viewsDelta) }}
                  </strong>
                </div>
                <div>
                  <small>{{ tx("panel.youtube.videos") }}</small>
                  <strong
                    :class="{
                      'ythub__delta--up': (growth.videosDelta || 0) > 0,
                      'ythub__delta--down': (growth.videosDelta || 0) < 0,
                    }"
                  >
                    {{ formatDelta(growth.videosDelta) }}
                  </strong>
                </div>
              </div>
              <div class="ythub__spark" aria-hidden="true">
                <span
                  v-for="b in growth.bars"
                  :key="b.date"
                  class="ythub__spark-bar"
                  :style="{ height: `${b.h}%` }"
                  :title="`${b.date}: ${formatCount(b.views)}`"
                />
              </div>
            </template>
          </div>

          <div
            v-if="insights?.recentVideos?.length"
            class="ythub__recent-perf"
          >
            <h4>{{ tx("panel.youtube.recentPerfTitle") }}</h4>
            <div class="ythub__recent-perf-list">
              <a
                v-for="v in insights.recentVideos"
                :key="v.id"
                class="ythub__recent-perf-row"
                :href="v.url"
                target="_blank"
                rel="noopener noreferrer"
              >
                <img
                  :src="v.thumb"
                  :alt="v.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
                <span class="ythub__vtitle">{{ v.title }}</span>
                <strong>{{ formatCount(v.viewCount) }}</strong>
              </a>
            </div>
          </div>
        </section>

        <section class="ythub__videos-wrap">
          <div class="ythub__videos-head">
            <h3>{{ tx("panel.youtube.videosTitle") }}</h3>
            <div class="ythub__tabs">
              <button
                type="button"
                :class="{ 'ythub__tab--on': videoTab === 'popular' }"
                @click="videoTab = 'popular'"
              >
                {{ tx("panel.youtube.popular") }}
              </button>
              <button
                type="button"
                :class="{ 'ythub__tab--on': videoTab === 'recent' }"
                @click="videoTab = 'recent'"
              >
                {{ tx("panel.youtube.recent") }}
              </button>
            </div>
          </div>

          <div v-if="!videos.length" class="ythub__state ythub__state--sm">
            {{ tx("panel.youtube.videosEmpty") }}
          </div>
          <div v-else class="ythub__videos">
            <a
              v-for="v in videos"
              :key="v.id"
              class="ythub__video"
              :href="v.url"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span class="ythub__thumb">
                <img
                  :src="v.thumb"
                  :alt="v.title"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
              </span>
              <span class="ythub__vtitle">{{ v.title }}</span>
            </a>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.ythub {
  max-width: max(1100px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.25rem 0.35rem 2rem;
  font-family: Montserrat, ui-sans-serif, system-ui, sans-serif;
  color: var(--panel-text, #e8eef7);
}

.ythub__head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-start;
  margin-bottom: 1.25rem;
}

.ythub__eyebrow {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.ythub__title {
  margin: 0.25rem 0 0;
  font-size: clamp(1.45rem, 3vw, 1.85rem);
  font-weight: 900;
  letter-spacing: -0.03em;
}

.ythub__lead {
  margin: 0.4rem 0 0;
  color: var(--panel-muted, #94a3b8);
  max-width: 36rem;
  line-height: 1.5;
  font-size: 0.92rem;
}

.ythub__head-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.ythub__refresh {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.4rem;
  padding: 0.45rem 0.85rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.04);
  color: inherit;
  font-weight: 700;
  cursor: pointer;
}

.ythub__chapters-btn {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.4rem;
  padding: 0.45rem 1.05rem;
  border-radius: 0.7rem;
  border: 1px solid rgba(255, 171, 64, 0.55);
  background: linear-gradient(135deg, #ff6b3d 0%, #ff5252 55%, #e53935 100%);
  color: #fff;
  font-weight: 800;
  font-size: 0.86rem;
  text-decoration: none;
  cursor: pointer;
  box-shadow: 0 6px 20px -8px rgba(255, 138, 64, 0.9);
  animation: ythub-chapters-glow 2.6s ease-in-out infinite;
}

.ythub__chapters-label {
  position: relative;
  z-index: 2;
}

.ythub__chapters-star {
  position: relative;
  z-index: 2;
  color: #fff3d6 !important;
  filter: drop-shadow(0 0 4px rgba(255, 213, 128, 0.95));
  transform-origin: center;
  animation: ythub-chapters-twinkle 1.9s ease-in-out infinite;
}

.ythub__chapters-shine {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    115deg,
    transparent 30%,
    rgba(255, 224, 170, 0.7) 50%,
    transparent 70%
  );
  background-size: 250% 100%;
  animation: ythub-chapters-shine 2.8s linear infinite;
}

.ythub__chapters-btn:hover {
  filter: brightness(1.07);
}

@keyframes ythub-chapters-shine {
  0% {
    background-position: 150% 0;
  }
  100% {
    background-position: -150% 0;
  }
}

@keyframes ythub-chapters-twinkle {
  0%,
  100% {
    transform: scale(1) rotate(0deg);
    opacity: 1;
  }
  50% {
    transform: scale(1.35) rotate(90deg);
    opacity: 0.85;
  }
}

@keyframes ythub-chapters-glow {
  0%,
  100% {
    box-shadow: 0 6px 18px -9px rgba(255, 138, 64, 0.75);
  }
  50% {
    box-shadow: 0 8px 26px -8px rgba(255, 171, 64, 1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ythub__chapters-btn,
  .ythub__chapters-star,
  .ythub__chapters-shine {
    animation: none;
  }
}

@media (max-width: 560px) {
  .ythub__chapters-btn {
    font-size: 0.8rem;
    padding: 0.45rem 0.75rem;
  }
}

.ythub__tabsrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin: 0 0 1.15rem;
}

.ythub__hub-tabs {
  display: inline-flex;
  gap: 0.3rem;
  margin: 0;
  padding: 0.25rem;
  border-radius: 999px;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: rgb(var(--ink) / 0.04);
}

.ythub__hub-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  border: 0;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font-weight: 750;
  font-size: 0.86rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  cursor: pointer;
}

.ythub__hub-tab--on {
  background: rgba(255, 82, 82, 0.22) !important;
  color: color-mix(in oklab, #fff var(--tn), #0f172a) !important;
}

.ythub__live-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.1rem 0.45rem;
  border-radius: 999px;
  background: rgba(239, 83, 80, 0.95);
  color: #fff;
  font-size: 0.68rem;
  font-weight: 800;
}

.ythub__follow-lead {
  margin: 0 0 0.85rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  line-height: 1.45;
  max-width: 40rem;
}

.ythub__follow-list {
  display: grid;
  gap: 0.85rem;
}

.ythub__follow {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 0.85rem;
  align-items: center;
  padding: 0.85rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.ythub__follow--live {
  border-color: rgba(239, 83, 80, 0.45);
  background:
    radial-gradient(ellipse 70% 120% at 0% 0%, rgba(239, 83, 80, 0.16), transparent 55%),
    rgb(var(--ink) / 0.03);
}

@media (max-width: 800px) {
  .ythub__follow {
    grid-template-columns: 1fr;
  }
}

.ythub__follow-channel {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  text-decoration: none;
  color: inherit;
  min-width: 0;
}

.ythub__follow-av {
  width: 3rem;
  height: 3rem;
  border-radius: 999px;
  object-fit: cover;
  border: 1px solid rgb(var(--ink) / 0.15);
  flex-shrink: 0;
}

.ythub__follow-meta {
  min-width: 0;
  flex: 1;
}

.ythub__follow-meta strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 800;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ythub__follow-meta small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
  font-weight: 650;
}

.ythub__live-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: auto;
  padding: 0.25rem 0.55rem;
  border-radius: 999px;
  background: #ef5350;
  color: #fff;
  font-size: 0.7rem;
  font-weight: 850;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  flex-shrink: 0;
}

.ythub__live-dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 0 0 3px rgb(var(--ink) / 0.25);
}

.ythub__follow-video {
  display: flex;
  gap: 0.65rem;
  align-items: center;
  text-decoration: none;
  color: inherit;
  min-width: 0;
}

.ythub__follow-video .ythub__thumb {
  width: 8.5rem;
  flex-shrink: 0;
  aspect-ratio: 16 / 9;
}

.ythub__follow-video .ythub__vtitle {
  -webkit-line-clamp: 2;
}

.ythub__empty,
.ythub__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.65rem;
  padding: 2.5rem 1rem;
  text-align: center;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.ythub__empty h2 {
  margin: 0;
  font-size: 1.15rem;
}

.ythub__empty p {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  max-width: 26rem;
}

.ythub__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  margin-top: 0.35rem;
  min-height: 2.5rem;
  padding: 0.55rem 1.1rem;
  border: 0;
  border-radius: 999px;
  background: #ff5252;
  color: #fff;
  font-weight: 800;
  text-decoration: none;
  cursor: pointer;
}

.ythub__btn:hover {
  background: #e53935;
}

.ythub__error {
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
  padding: 0.85rem 1rem;
  border-radius: 0.75rem;
  background: rgba(239, 83, 80, 0.12);
  border: 1px solid rgba(239, 83, 80, 0.3);
}

.ythub__banner {
  display: flex;
  gap: 1rem;
  align-items: center;
  padding: 1.1rem 1.2rem;
  border-radius: 1rem;
  border: 1px solid rgba(255, 82, 82, 0.25);
  background:
    radial-gradient(ellipse 80% 120% at 0% 0%, rgba(255, 82, 82, 0.18), transparent 55%),
    rgb(var(--ink) / 0.03);
  margin-bottom: 1rem;
}

.ythub__av {
  width: 4.5rem;
  height: 4.5rem;
  border-radius: 999px;
  object-fit: cover;
  border: 2px solid rgb(var(--ink) / 0.2);
  flex-shrink: 0;
  background: rgba(255, 82, 82, 0.2);
}

.ythub__av--fallback {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.35rem;
  font-weight: 900;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.ythub__banner-meta h2 {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 850;
}

.ythub__banner-meta p {
  margin: 0.2rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
}

.ythub__ext {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin-top: 0.45rem;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
  text-decoration: none;
  font-weight: 700;
  font-size: 0.86rem;
}

.ythub__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin-bottom: 1.25rem;
}

@media (max-width: 700px) {
  .ythub__stats {
    grid-template-columns: 1fr;
  }
}

.ythub__stat {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  padding: 0.95rem 1rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.ythub__stat-ico {
  display: inline-flex;
  width: 2.4rem;
  height: 2.4rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.7rem;
  background: rgba(255, 82, 82, 0.14);
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
}

.ythub__stat small {
  display: block;
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.ythub__stat strong {
  font-size: 1.25rem;
  font-weight: 900;
  letter-spacing: -0.02em;
}

.ythub__videos-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: 0.85rem;
}

.ythub__videos-head h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
}

.ythub__tabs {
  display: inline-flex;
  gap: 0.3rem;
  padding: 0.2rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.05);
  border: 1px solid rgb(var(--ink) / 0.08);
}

.ythub__tabs button {
  border: 0;
  background: transparent;
  color: var(--panel-muted, #94a3b8);
  font-weight: 700;
  font-size: 0.82rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  cursor: pointer;
}

.ythub__tab--on {
  background: rgba(255, 82, 82, 0.2) !important;
  color: color-mix(in oklab, #fff var(--tn), #0f172a) !important;
}

.ythub__videos {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

@media (max-width: 900px) {
  .ythub__videos {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .ythub__videos {
    grid-template-columns: 1fr;
  }
}

.ythub__video {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  text-decoration: none;
  color: inherit;
}

.ythub__thumb {
  display: block;
  aspect-ratio: 16 / 9;
  border-radius: 0.75rem;
  overflow: hidden;
  border: 1px solid rgb(var(--ink) / 0.1);
  background: #000;
}

.ythub__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.ythub__vtitle {
  font-size: 0.86rem;
  font-weight: 650;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ythub__state--sm {
  padding: 1.25rem;
}

.ythub__insights {
  margin: 0 0 1.35rem;
  padding: 1rem 1.05rem 1.15rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--ink) / 0.03);
}

.ythub__age {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
  font-weight: 700;
}

.ythub__ratio-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.75rem;
  margin-bottom: 1rem;
}

@media (max-width: 900px) {
  .ythub__ratio-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.ythub__gauge {
  --gauge: #ff8a80;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.45rem;
  padding: 1rem 0.7rem 0.85rem;
  border-radius: 1rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background:
    radial-gradient(ellipse 80% 60% at 50% 0%, color-mix(in srgb, var(--gauge) 18%, transparent), transparent 70%),
    rgb(var(--shade) / calc(0.22 * var(--sh)));
  text-align: center;
}

.ythub__gauge--low {
  --gauge: #ffab91;
}

.ythub__gauge--mid {
  --gauge: #ff8a80;
}

.ythub__gauge--high {
  --gauge: color-mix(in srgb, #69f0ae var(--gk), var(--gb));
}

.ythub__gauge-ring {
  position: relative;
  width: 6.6rem;
  height: 6.6rem;
}

.ythub__gauge-ring svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}

.ythub__gauge-track,
.ythub__gauge-arc {
  fill: none;
  stroke-width: 8;
  stroke-linecap: round;
}

.ythub__gauge-track {
  stroke: rgb(var(--ink) / calc(0.08 + var(--ia)));
}

.ythub__gauge-arc {
  stroke: var(--gauge);
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--gauge) 45%, transparent));
  transition: stroke-dashoffset 0.85s cubic-bezier(0.22, 1, 0.36, 1);
}

.ythub__gauge-core {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.15rem;
  pointer-events: none;
  z-index: 1;
}

.ythub__gauge-ico {
  color: var(--gauge) !important;
  opacity: 0.95;
}

.ythub__gauge-core strong {
  font-size: 1.05rem;
  font-weight: 900;
  letter-spacing: -0.03em;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  line-height: 1.1;
}

.ythub__gauge small {
  font-size: 0.68rem;
  font-weight: 850;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: color-mix(in oklab, #ffcdd2 var(--ck), #904652);
}

.ythub__gauge span {
  font-size: 0.72rem;
  color: var(--panel-muted, #94a3b8);
  line-height: 1.35;
  max-width: 11rem;
}

.ythub__gauge em {
  font-style: normal;
  font-size: 0.72rem;
  font-weight: 800;
  color: var(--gauge);
  opacity: 0.9;
}

.ythub__growth {
  margin-top: 0.35rem;
  padding-top: 0.85rem;
  border-top: 1px solid rgb(var(--ink) / 0.06);
}

.ythub__growth-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 0.75rem;
  margin-bottom: 0.65rem;
}

.ythub__growth-head h4,
.ythub__recent-perf h4 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
}

.ythub__growth-head small {
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
}

.ythub__growth-empty {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.86rem;
  line-height: 1.45;
}

.ythub__growth-deltas {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
  margin-bottom: 0.75rem;
}

.ythub__growth-deltas small {
  display: block;
  font-size: 0.68rem;
  color: var(--panel-muted, #94a3b8);
  font-weight: 700;
  text-transform: uppercase;
}

.ythub__growth-deltas strong {
  font-size: 1.05rem;
  font-weight: 900;
}

.ythub__delta--up {
  color: color-mix(in oklab, #69f0ae var(--ck), #067349);
}

.ythub__delta--down {
  color: color-mix(in oklab, #ef9a9a var(--ck), #984044);
}

.ythub__spark {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 4.25rem;
  padding: 0.35rem 0.2rem;
}

.ythub__spark-bar {
  flex: 1;
  min-width: 4px;
  border-radius: 3px 3px 0 0;
  background: linear-gradient(180deg, #ff8a80, #ff5252);
  opacity: 0.85;
}

.ythub__recent-perf {
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid rgb(var(--ink) / 0.06);
}

.ythub__recent-perf-list {
  display: grid;
  gap: 0.45rem;
  margin-top: 0.55rem;
}

.ythub__recent-perf-row {
  display: grid;
  grid-template-columns: 4.5rem minmax(0, 1fr) auto;
  gap: 0.65rem;
  align-items: center;
  text-decoration: none;
  color: inherit;
  padding: 0.35rem;
  border-radius: 0.65rem;
}

.ythub__recent-perf-row:hover {
  background: rgb(var(--ink) / 0.04);
}

.ythub__recent-perf-row img {
  width: 4.5rem;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: 0.45rem;
  border: 1px solid rgb(var(--ink) / 0.1);
}

.ythub__recent-perf-row strong {
  font-size: 0.86rem;
  font-weight: 850;
  color: color-mix(in oklab, #ff8a80 var(--ck), #aa2a29);
  white-space: nowrap;
}
</style>
