<script setup lang="ts">
import Friend_Hours from "~/components/common/Friend_Hours.vue";
import PanelBreadcrumb from "~/components/panel/PanelBreadcrumb.vue";
import GameStoryBars from "~/components/panel/GameStoryBars.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import {
  steamHeaderUrl,
  steamHours,
  useSteamHub,
  type SteamAchievementRow,
} from "~/composables/platforms/useSteamHub";
import { enrichSteamCoversFromStore, steamCoverSrc } from "~/utils/platforms/steamCover";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const route = useRoute();
const { tx, locale } = useAppLocale();
const {
  steamLinked,
  steamId,
  findGame,
  loadOwnedGames,
  setProgressFromDetail,
} = useSteamHub();

const appId = computed(() => {
  const raw = String(route.params.appId || "");
  return /^\d+$/.test(raw) ? Number(raw) : 0;
});

const friendHours = useFriendHours();
const hoursItem = computed(() => ({ id: `steam_${appId.value}`, steamAppId: appId.value, name: findGame(appId.value)?.name || "" }));
// Ad, konsolda oynayan arkadaşları eşleştirir: kütüphane gelince bir kez daha sorulur
watch(() => `${appId.value}|${hoursItem.value.name}`, () => appId.value && void friendHours.load([hoursItem.value]), { immediate: true });

const loading = ref(true);
const errorMsg = ref("");
const achFilter = ref<"all" | "earned" | "locked">("all");
const sortMode = ref<"recent" | "rare">("recent");
const gameName = ref("");
const headerUrl = ref("");
const playtimeMin = ref(0);
const globalPct = ref<Record<string, number>>({});
const friendsPlaying = ref<
  Array<{
    steamId: string;
    personaname: string;
    avatarfull: string | null;
    gameExtraInfo: string | null;
    profileurl: string | null;
  }>
>([]);
const friendsPrivate = ref(false);
const friendsLoaded = ref(false);
const achData = ref<{
  gameName: string | null;
  unlocked: number;
  total: number;
  completionPct: number;
  isComplete: boolean;
  achievements: SteamAchievementRow[];
} | null>(null);

useSeoMeta({
  title: () =>
    `${gameName.value || tx("panel.steam.achievements")} | npmrungame`,
  robots: "noindex, nofollow",
});

const crumbs = computed(() => [
  { label: tx("panel.nav.platforms.steam"), to: "/dashboard/platforms/steam" },
  {
    label: tx("panel.steam.library"),
    to: "/dashboard/platforms/steam?tab=library",
  },
  { label: gameName.value || `#${appId.value}` },
]);

const sorted = computed(() => {
  const list = achData.value?.achievements || [];
  return [...list].sort((a, b) => {
    if (sortMode.value === "rare") {
      const pa = globalPct.value[a.apiName] ?? 999;
      const pb = globalPct.value[b.apiName] ?? 999;
      if (pa !== pb) return pa - pb;
    }
    if (a.achieved !== b.achieved) return a.achieved ? -1 : 1;
    return (b.unlockTime || 0) - (a.unlockTime || 0);
  });
});

function rarityLabel(apiName: string) {
  const p = globalPct.value[apiName];
  if (p == null) return "";
  if (p < 1) return pctText(p.toFixed(1));
  if (p < 10) return pctText(p.toFixed(1));
  return pctText(Math.round(p));
}

function isUltraRare(apiName: string) {
  const p = globalPct.value[apiName];
  return p != null && p > 0 && p < 5;
}

function hasKnownAchName(a: SteamAchievementRow) {
  const name = String(a.displayName || "").trim();
  if (name.length < 2) return false;
  // Gizli ve isimsiz (apiName fallback) olanları atla
  if (a.hidden && (!a.description || name === a.apiName)) return false;
  return true;
}

function youtubeGuideUrl(achName: string) {
  const game = gameName.value || "";
  const q = [game, achName, "how to unlock", "achievement guide"]
    .filter(Boolean)
    .join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

function formatUnlockAt(unixSec: number) {
  if (!unixSec || unixSec <= 0) return "";
  const d = new Date(unixSec * 1000);
  if (Number.isNaN(d.getTime())) return "";
  const loc = locale.value === "en" ? "en-GB" : "tr-TR";
  return d.toLocaleString(loc, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const unlockedCount = computed(
  () => achData.value?.unlocked ?? sorted.value.filter((a) => a.achieved).length
);
const lockedCount = computed(() => {
  const total = achData.value?.total ?? sorted.value.length;
  return Math.max(0, total - unlockedCount.value);
});

const visible = computed(() => {
  if (achFilter.value === "earned") {
    return sorted.value.filter((a) => a.achieved);
  }
  if (achFilter.value === "locked") {
    return sorted.value.filter((a) => !a.achieved);
  }
  return sorted.value;
});

/** Steam'de şu an bu oyunu oynayan kişi sayısı (5 dk önbellekli) */
const currentPlayers = ref<number | null>(null);
async function loadCurrentPlayers(id: number) {
  currentPlayers.value = null;
  shownPlayers.value = 0;
  const res = await $fetch<{ players: Record<string, number | null> }>(
    "/api/steam/current-players",
    { query: { appIds: String(id) } },
  ).catch(() => null);
  if (id === appId.value) currentPlayers.value = res?.players?.[String(id)] ?? null;
}
/** Sayı sayarak yükselsin (count-up); yeni değer gelince eskisinden kayar */
const shownPlayers = ref(0);
let countRaf = 0;
watch(currentPlayers, (to) => {
  if (!import.meta.client || to == null) return;
  cancelAnimationFrame(countRaf);
  const from = shownPlayers.value;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduce || from === to) {
    shownPlayers.value = to;
    return;
  }
  const dur = from === 0 ? 1400 : 900;
  const t0 = performance.now();
  const step = (t: number) => {
    const p = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    shownPlayers.value = Math.round(from + (to - from) * eased);
    if (p < 1) countRaf = requestAnimationFrame(step);
  };
  countRaf = requestAnimationFrame(step);
});
// Sayfa açıkken 5 dk'da bir tazele (sunucu önbelleği de 5 dk)
let livePoll: ReturnType<typeof setInterval> | null = null;
onMounted(() => {
  livePoll = setInterval(() => {
    if (document.visibilityState === "visible" && appId.value) {
      void refreshCurrentPlayers(appId.value);
    }
  }, 5 * 60_000);
});
onBeforeUnmount(() => {
  cancelAnimationFrame(countRaf);
  if (livePoll) clearInterval(livePoll);
});
async function refreshCurrentPlayers(id: number) {
  const res = await $fetch<{ players: Record<string, number | null> }>(
    "/api/steam/current-players",
    { query: { appIds: String(id) } },
  ).catch(() => null);
  const n = res?.players?.[String(id)];
  if (id === appId.value && n != null) currentPlayers.value = n;
}
const currentPlayersText = computed(() =>
  currentPlayers.value == null
    ? ""
    : tx("panel.steam.liveCount").replace(
        "{n}",
        shownPlayers.value.toLocaleString(locale.value === "en" ? "en-US" : "tr-TR"),
      ),
);

async function load() {
  void loadCurrentPlayers(appId.value);
  if (!steamLinked.value || !appId.value) {
    loading.value = false;
    errorMsg.value = tx("panel.steam.connectCta");
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    await loadOwnedGames();
    let g = findGame(appId.value);
    if (g) {
      await enrichSteamCoversFromStore([g]);
      g = findGame(appId.value) || g;
      gameName.value = g.name;
      headerUrl.value = steamCoverSrc(g) || g.headerUrl;
      playtimeMin.value = g.playtimeForeverMin;
    } else {
      const tmp = {
        appId: appId.value,
        name: "",
        playtimeForeverMin: 0,
        playtime2WeeksMin: 0,
        iconUrl: null as string | null,
        capsuleUrl: "",
        headerUrl: steamHeaderUrl(appId.value),
        coverUrls: [steamHeaderUrl(appId.value)],
      };
      await enrichSteamCoversFromStore([tmp]);
      headerUrl.value = steamCoverSrc(tmp) || steamHeaderUrl(appId.value);
    }

    const res = await $fetch<{
      success: boolean;
      message?: string;
      data: typeof achData.value;
    }>("/api/steam/player-achievements", {
      query: { steamId: steamId.value, appId: appId.value },
    });

    if (!res?.success || !res.data) {
      errorMsg.value = res?.message || tx("panel.steam.noAchievements");
      achData.value = null;
      return;
    }
    achData.value = res.data;
    if (res.data.gameName) gameName.value = res.data.gameName;
    setProgressFromDetail(appId.value, res.data);

    const [globalRes, friendsRes] = await Promise.all([
      $fetch<{
        success: boolean;
        data: { achievements: Array<{ name: string; percent: number }> } | null;
      }>("/api/steam/global-achievements", {
        query: { appId: appId.value },
      }).catch(() => null),
      $fetch<{
        success: boolean;
        data: { playing: typeof friendsPlaying.value };
      }>("/api/steam/friends", {
        query: { steamId: steamId.value, appId: appId.value },
      }).catch(() => null),
    ]);

    const map: Record<string, number> = {};
    for (const row of globalRes?.data?.achievements || []) {
      map[row.name] = row.percent;
    }
    globalPct.value = map;

    friendsPrivate.value = friendsRes != null && !friendsRes.success;
    friendsPlaying.value = friendsRes?.data?.playing || [];
    friendsLoaded.value = true;
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.steam.noAchievements");
  } finally {
    loading.value = false;
  }
}

watch(
  [steamId, appId],
  () => {
    if (appId.value) load();
  },
  { immediate: true }
);
</script>

<template>
  <div class="sg">
    <PanelBreadcrumb :items="crumbs" />

    <section
      class="sg-hero k-dark"
      :class="{ 'sg-hero--plat': achData?.isComplete }"
      :style="
        headerUrl ? { backgroundImage: `url(${headerUrl})` } : undefined
      "
    >
      <div class="sg-hero__veil" />
      <div class="sg-hero__inner">
        <NuxtLink
          to="/dashboard/platforms/steam?tab=library"
          class="sg-back"
        >
          <v-icon icon="mdi-arrow-left" size="18" />
          {{ tx("panel.steam.backLibrary") }}
        </NuxtLink>
        <p
          v-if="currentPlayersText"
          class="sg-live"
          :title="tx('panel.steam.liveTitle')"
        >
          <span class="sg-live__badge">
            <span class="sg-live__dot" aria-hidden="true" />
            {{ tx("panel.steam.live") }}
          </span>
          {{ currentPlayersText }}
        </p>
        <div class="sg-hero__id">
          <h1>{{ gameName || `App ${appId}` }}</h1>
          <p v-if="playtimeMin" class="sg-hero__hours">
            <v-icon icon="mdi-clock-outline" size="16" />
            {{ steamHours(playtimeMin) }} {{ tx("panel.steam.hours") }}
          </p>
          <GameStoryBars v-if="gameName" :name="gameName" platform="steam" :minutes="playtimeMin || null" tint="#66c0f4" />
        </div>

        <div v-if="achData" class="sg-score">
          <div
            class="sg-ring"
            :style="{
              background: `conic-gradient(${
                achData.isComplete ? '#f5d76e' : '#69f0ae'
              } ${achData.completionPct * 3.6}deg, rgba(255,255,255,0.12) 0)`,
            }"
          >
            <span>{{ pctText(achData.completionPct) }}</span>
          </div>
          <div>
            <strong>
              {{ achData.unlocked }}/{{ achData.total }}
              {{ tx("panel.steam.achievements") }}
            </strong>
            <p v-if="achData.isComplete" class="sg-plat">
              <v-icon icon="mdi-trophy" size="16" />
              {{ tx("panel.steam.complete") }}
            </p>
            <p v-else>{{ tx("panel.steam.unlockedFirst") }}</p>
          </div>
        </div>
      </div>
    </section>

    <Friend_Hours list :rows="friendHours.of(hoursItem)" />

    <div v-if="loading" class="sg-loading">
      <v-progress-circular indeterminate color="#69f0ae" size="36" />
    </div>
    <p v-else-if="errorMsg" class="sg-err">{{ errorMsg }}</p>
    <template v-else-if="achData">
      <section v-if="friendsLoaded" class="sg-friends">
        <h2>{{ tx("panel.steam.friendsPlayingTitle") }}</h2>
        <p v-if="friendsPrivate" class="sg-friends__hint">
          {{ tx("panel.steam.friendsPrivate") }}
        </p>
        <ul v-else-if="friendsPlaying.length" class="sg-friends__list">
          <li v-for="f in friendsPlaying" :key="f.steamId">
            <img v-if="f.avatarfull" :src="f.avatarfull" alt="" />
            <div>
              <strong>{{ f.personaname }}</strong>
              <em>{{ tx("panel.steam.friendsPlayingNow") }}</em>
            </div>
          </li>
        </ul>
        <p v-else class="sg-friends__hint">
          {{ tx("panel.steam.friendsPlayingEmpty") }}
        </p>
      </section>

      <div class="sg-chips" role="tablist" :aria-label="tx('panel.steam.achievements')">
        <button
          type="button"
          role="tab"
          class="sg-chip"
          :class="{ 'sg-chip--on': achFilter === 'all' }"
          :aria-selected="achFilter === 'all'"
          @click="achFilter = 'all'"
        >
          {{ tx("panel.steam.achFilterAll") }}
          <span>{{ achData.total }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="sg-chip"
          :class="{ 'sg-chip--on': achFilter === 'earned' }"
          :aria-selected="achFilter === 'earned'"
          @click="achFilter = 'earned'"
        >
          {{ tx("panel.steam.achFilterEarned") }}
          <span>{{ unlockedCount }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="sg-chip"
          :class="{ 'sg-chip--on': achFilter === 'locked' }"
          :aria-selected="achFilter === 'locked'"
          @click="achFilter = 'locked'"
        >
          {{ tx("panel.steam.achFilterLocked") }}
          <span>{{ lockedCount }}</span>
        </button>
        <button
          type="button"
          class="sg-chip"
          :class="{ 'sg-chip--on': sortMode === 'rare' }"
          @click="sortMode = sortMode === 'rare' ? 'recent' : 'rare'"
        >
          <v-icon icon="mdi-diamond-stone" size="16" />
          {{ tx("panel.steam.rareSort") }}
        </button>
      </div>
      <ul class="sg-list">
        <li
          v-for="(a, i) in visible"
          :key="a.apiName"
          class="sg-steam"
          :class="{
            'sg-steam--off': !a.achieved,
            'sg-steam--rare': isUltraRare(a.apiName),
          }"
          :style="{ '--i': i }"
        >
          <span class="sg-steam__wm" aria-hidden="true">
            <v-icon icon="mdi-steam" size="108" />
          </span>
          <div class="sg-steam__icon-wrap">
            <img
              v-if="(a.achieved ? a.icon : a.iconGray) || a.icon"
              :src="(a.achieved ? a.icon : a.iconGray) || a.icon || ''"
              alt=""
              width="72"
              height="72"
              decoding="async"
              loading="lazy"
              class="sg-steam__icon"
            />
            <span
              v-else
              class="sg-steam__icon sg-steam__icon--fb"
              aria-hidden="true"
            >
              <v-icon icon="mdi-trophy" size="26" />
            </span>
            <span
              v-if="rarityLabel(a.apiName)"
              class="sg-steam__rate"
              :title="tx('panel.steam.rareGlobal')"
            >
              {{ rarityLabel(a.apiName) }}
            </span>
          </div>
          <div class="sg-steam__body">
            <p class="sg-steam__line">
              <b>{{ a.displayName }}</b>
              <span v-if="a.achieved"> {{ tt("isimli başarımı kazandın") }}</span>
            </p>
            <p
              v-if="a.description || (a.hidden && !a.achieved)"
              class="sg-steam__desc"
            >
              {{ a.description || "…" }}
            </p>
            <time
              v-if="a.achieved && formatUnlockAt(a.unlockTime)"
              class="sg-steam__time"
              :datetime="new Date(a.unlockTime * 1000).toISOString()"
            >
              {{
                tx("panel.steam.unlockedAt").replace(
                  "{date}",
                  formatUnlockAt(a.unlockTime)
                )
              }}
            </time>
            <a
              v-if="!a.achieved && hasKnownAchName(a)"
              class="sg-yt"
              :href="youtubeGuideUrl(a.displayName)"
              target="_blank"
              rel="noopener noreferrer"
              :title="tx('panel.home.missedAch.ytTitle')"
            >
              <v-icon icon="mdi-youtube" size="15" />
              {{ tx("panel.home.missedAch.ytCta") }}
            </a>
          </div>
          <v-icon
            v-if="a.achieved"
            class="sg-steam__check"
            icon="mdi-check-circle"
            size="20"
          />
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.sg {
  width: 100%;
  max-width: max(1280px * var(--wide-k, 1), var(--wide-min, 0px));
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.sg-hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 20px;
  min-height: 300px;
  background: color-mix(in srgb, #0d1f18 var(--dk), #fff) center / cover no-repeat;
  /* Kenar çizgisi yok: çizginin altında kapak karartılmadan kalıp ince şerit gibi görünüyordu */
  border: 0;
  box-shadow: 0 18px 40px rgb(8 24 18 / calc(0.16 * var(--sh)));
}
/* Platin: altın halka karartmanın üstünde dursun diye perdeye çizilir */
.sg-hero--plat .sg-hero__veil {
  box-shadow: inset 0 0 0 1px rgba(245, 215, 110, 0.5);
  border-radius: inherit;
}
.sg-hero__veil {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: linear-gradient(
    105deg,
    rgba(4, 14, 10, 0.92) 0%,
    rgba(4, 14, 10, 0.7) 45%,
    rgba(4, 14, 10, 0.4) 100%
  );
}
/* Sol üst: geri · sağ üst: canlı oyuncu · sol alt: ad + saat · sağ alt: başarım halkası */
.sg-hero__inner {
  position: relative;
  z-index: 1;
  min-height: 300px;
  padding: 1.35rem 1.5rem 1.5rem;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto 1fr auto;
  grid-template-areas:
    "back live"
    ". ."
    "id score";
  align-items: end;
  gap: 0.75rem 1.25rem;
}
.sg-hero__inner > .sg-back {
  grid-area: back;
  align-self: start;
}
.sg-hero__inner > .sg-live {
  grid-area: live;
  align-self: start;
}
.sg-hero__id {
  grid-area: id;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}
.sg-hero__inner > .sg-score {
  grid-area: score;
  margin-top: 0;
  gap: 0.75rem;
  padding: 0.3rem 1.1rem 0.3rem 0.3rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(6, 12, 10, 0.82) var(--dk), rgb(255 255 255 / 0.82));
}
@media (max-width: 640px) {
  .sg-hero__inner {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      "back"
      "live"
      "."
      "id"
      "score";
    grid-template-rows: auto auto 1fr auto auto;
  }
  .sg-hero__inner > .sg-live,
  .sg-hero__inner > .sg-score {
    justify-self: start;
  }
}
.sg-back {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  width: fit-content;
  color: color-mix(in oklab, #9ff5c0 var(--ck), #007343);
  font-size: 0.82rem;
  font-weight: 700;
  text-decoration: none;
}
.sg-hero h1 {
  margin: 0;
  font-size: clamp(1.4rem, 3vw, 2rem);
  color: color-mix(in oklab, #f3fff8 var(--tn), #0f172a);
  line-height: 1.15;
}
.sg-hero__hours {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  color: color-mix(in oklab, rgba(200, 255, 224, 0.7) var(--tk), rgb(11 18 32 / 0.9));
  font-size: 0.88rem;
}
/* Canlı oyuncu çipi (kırmızı, nabız animasyonlu) */
.sg-live {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  padding: 0.32rem 0.85rem 0.32rem 0.7rem;
  border-radius: 999px;
  color: #fff;
  font-size: 0.82rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  background: #ef4444;
  box-shadow: 0 4px 14px rgb(239 68 68 / 0.3);
}
.sg-live__badge {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding-right: 0.5rem;
  border-right: 1px solid rgb(var(--ink) / 0.4);
  font-size: 0.68rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.sg-live__dot {
  width: 0.45rem;
  height: 0.45rem;
  border-radius: 999px;
  background: #fff;
  animation: sg-live 1.4s ease-in-out infinite;
}
@keyframes sg-live {
  0%,
  100% {
    opacity: 1;
    box-shadow: 0 0 0 0 rgb(255 255 255 / 0.7);
  }
  50% {
    opacity: 0.45;
    box-shadow: 0 0 0 4px rgb(255 255 255 / 0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .sg-live__dot {
    animation: none;
  }
}
.sg-score {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  margin-top: 0.35rem;
}
.sg-ring {
  width: 72px;
  height: 72px;
  border-radius: 50%;
  display: grid;
  place-items: center;
}
.sg-ring span {
  width: 54px;
  height: 54px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, #0b1612 var(--dk), #fff);
  color: color-mix(in oklab, #eafff2 var(--tn), #0f172a);
  font-weight: 800;
}
.sg-score strong {
  display: block;
  color: color-mix(in oklab, #eafff2 var(--tn), #0f172a);
}
.sg-score p {
  margin: 0.2rem 0 0;
  color: color-mix(in oklab, rgba(200, 255, 224, 0.6) var(--tk), rgb(11 18 32 / 0.8));
  font-size: 0.85rem;
}
.sg-plat {
  display: inline-flex !important;
  align-items: center;
  gap: 0.3rem;
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06) !important;
  font-weight: 700;
}
.sg-loading {
  display: flex;
  justify-content: center;
  padding: 2rem;
}
.sg-err {
  margin: 0;
  padding: 0.75rem 0.9rem;
  border-radius: 10px;
  background: rgba(180, 40, 60, 0.12);
  color: #a12a3c;
}
.sg-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.sg-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.85rem;
  border-radius: 999px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0f1c17);
  color: var(--panel-muted, #94a3b8);
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition:
    background 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}
.sg-chip span {
  display: inline-flex;
  min-width: 1.35rem;
  justify-content: center;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 18%, transparent);
  font-size: 0.72rem;
  font-weight: 800;
}
.sg-chip--on {
  border-color: var(--panel-accent, #69f0ae);
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 16%, var(--panel-card, #0f1c17));
  color: var(--panel-accent, #69f0ae);
}
.sg-chip--on span {
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 22%, transparent);
  color: inherit;
}
/* .x[attr] .y  → Vue scoped .y’yi düşürüp stilleri panel-shell’e basıyordu */
:global(.panel-shell[data-theme="light"] .sg-chip) {
  background: #f1f4f8;
  color: #334155;
}
:global(.panel-shell[data-theme="light"] .sg-chip--on) {
  color: #2563eb;
  background: rgb(37 99 235 / 0.1);
  border-color: #2563eb;
}
.sg-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}
@media (min-width: 720px) {
  .sg-list {
    grid-template-columns: repeat(2, minmax(0, 1fr)); /* col-6 */
  }
}
.sg-friends {
  padding: 0.95rem 1.05rem;
  border-radius: 14px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.1));
  background: var(--panel-card, #0f1c17);
}
.sg-friends h2 {
  margin: 0 0 0.45rem;
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--panel-text, #e8eef7);
}
.sg-friends__hint {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.84rem;
}
.sg-friends__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
}
.sg-friends__list li {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0.55rem;
  border-radius: 999px;
  background: var(--panel-soft, rgb(0 0 0 / 0.22));
  border: 1px solid var(--panel-border);
}
.sg-friends__list img {
  width: 28px;
  height: 28px;
  border-radius: 999px;
}
.sg-friends__list strong {
  display: block;
  font-size: 0.8rem;
}
.sg-friends__list em {
  font-style: normal;
  font-size: 0.68rem;
  color: var(--panel-muted);
}
/* Akış Steam kartı (dff-steam) ile aynı dil — col-6 grid */
.sg-steam {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.85rem;
  align-items: center;
  min-height: 100%;
  padding: 0.8rem 0.9rem;
  border-radius: 0.35rem;
  background: linear-gradient(90deg, color-mix(in srgb, #1b2838 var(--dk), #fff) 0%, color-mix(in srgb, #171a21 var(--dk), #fff) 55%, color-mix(in srgb, #1b2838 var(--dk), #fff) 100%);
  border: 1px solid rgba(102, 192, 244, 0.22);
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / calc(0.25 * var(--sh)));
  position: relative;
  overflow: hidden;
  isolation: isolate;
  color: color-mix(in oklab, #c7d0db var(--tn), #0f172a);
  animation: sg-rise 0.35s ease both;
  animation-delay: calc(var(--i, 0) * 0.018s);
}
.sg-steam--rare {
  border-color: rgba(245, 215, 110, 0.5);
  box-shadow:
    inset 0 0 0 1px rgb(0 0 0 / calc(0.25 * var(--sh))),
    0 0 0 1px rgba(245, 215, 110, 0.12);
}
.sg-steam--off {
  opacity: 0.72;
  filter: saturate(0.7);
}
.sg-steam__wm {
  position: absolute;
  right: -0.55rem;
  bottom: -1.05rem;
  z-index: 0;
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  opacity: 0.2;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 22px rgba(102, 192, 244, 0.35));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}
.sg-steam > :not(.sg-steam__wm) {
  position: relative;
  z-index: 1;
}
.sg-steam__icon-wrap {
  position: relative;
  flex-shrink: 0;
}
.sg-steam__icon {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.35rem;
  object-fit: cover;
  border: 2px solid #5c7e10;
  background: #000;
  display: block;
}
.sg-steam--off .sg-steam__icon {
  border-color: rgba(102, 192, 244, 0.28);
  filter: grayscale(0.35);
}
.sg-steam__icon--fb {
  display: grid;
  place-items: center;
  color: color-mix(in oklab, #c4b550 var(--ck), #6d6102);
  background: color-mix(in srgb, #0e141c var(--dk), #fff);
}
.sg-steam__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(8, 14, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(102, 192, 244, 0.45);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}
.sg-steam__body {
  min-width: 0;
  align-self: center;
}
.sg-steam__line {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.35;
  color: color-mix(in oklab, #c7d0db var(--tn), #0f172a);
}
.sg-steam__line b {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.sg-steam__desc {
  margin: 0.28rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklab, #acb2b8 var(--tk), #0b1220);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.sg-steam__time {
  display: block;
  margin-top: 0.22rem;
  font-size: 0.66rem;
  font-weight: 700;
  color: color-mix(in oklab, #7a8490 var(--tk), #0b1220);
}
.sg-steam__check {
  color: color-mix(in oklab, #66c0f4 var(--ck), #006894);
  align-self: center;
  flex-shrink: 0;
}
@keyframes sg-rise {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

.sg-yt {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.45rem;
  padding: 0.22rem 0.5rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #ff0033 35%, transparent);
  background: color-mix(in srgb, #ff0033 10%, transparent);
  color: color-mix(in oklab, #ff8a9b var(--ck), #a82848);
  font-size: 0.7rem;
  font-weight: 750;
  text-decoration: none;
  line-height: 1.2;
}
.sg-yt:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}
</style>
