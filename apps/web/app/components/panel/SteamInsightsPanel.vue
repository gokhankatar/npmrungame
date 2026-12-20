<script setup lang="ts">
import { useAppLocale } from "~/composables/ui/useAppLocale";
import {
  steamHours,
  steamHeaderUrl,
  type SteamAchProgress,
  type SteamGame,
} from "~/composables/platforms/useSteamHub";
import { useSteamInsights } from "~/composables/platforms/useSteamInsights";

const props = defineProps<{
  games: SteamGame[];
  platinumCount: number;
  wishlist: Array<{
    appId: number;
    name: string;
    discountPct: number;
    headerUrl?: string;
  }>;
  /** Hub yüklemesi bitti mi — 0 oyunda da skeleton bitsin */
  ready?: boolean;
  /** appId → başarım özeti (sayfanın arka plan taraması) */
  progressByApp?: Record<number, SteamAchProgress>;
  progressScanning?: boolean;
}>();

const emit = defineEmits<{
  (e: "open-tab", tab: "library"): void;
}>();

const { tx, locale } = useAppLocale();
const { yearRecap, radarMatch, discounts, friendsLive, refreshInsights } =
  useSteamInsights();

const loading = ref(true);
const errorMsg = ref("");
const booted = ref(false);
/** Kimler listelendi — boş oyunda bile açılabilir */
const showAllFriends = ref(false);

/* ── Platine en yakın ─────────────────────────────────────────── */
const NEAR_MIN_PCT = 40;
const nearPlatinum = computed(() => {
  const map = props.progressByApp || {};
  return props.games
    .map((g) => ({ game: g, p: map[g.appId] }))
    .filter(
      (x): x is { game: SteamGame; p: SteamAchProgress } =>
        !!x.p &&
        x.p.status === "ready" &&
        !x.p.isComplete &&
        x.p.total > 0 &&
        x.p.completionPct >= NEAR_MIN_PCT
    )
    .sort(
      (a, b) =>
        b.p.completionPct - a.p.completionPct ||
        a.p.total - a.p.unlocked - (b.p.total - b.p.unlocked)
    )
    .slice(0, 8);
});
const progressKnown = computed(
  () => Object.keys(props.progressByApp || {}).length > 0
);

/* ── Bekleyenler / Tozlananlar ────────────────────────────────── */
const BACKLOG_MAX_MIN = 60;
const DUSTY_MIN_MIN = 5 * 60;
const DUSTY_IDLE_SEC = 365 * 24 * 3600;

const backlog = computed(() =>
  props.games
    .filter((g) => g.playtimeForeverMin < BACKLOG_MAX_MIN)
    .sort(
      (a, b) =>
        a.playtimeForeverMin - b.playtimeForeverMin ||
        a.name.localeCompare(b.name, "tr")
    )
);
const backlogNever = computed(
  () => backlog.value.filter((g) => !g.playtimeForeverMin).length
);
const backlogPct = computed(() =>
  props.games.length
    ? Math.round((backlog.value.length / props.games.length) * 100)
    : 0
);

const dusty = computed(() => {
  const cutoff = Math.floor(Date.now() / 1000) - DUSTY_IDLE_SEC;
  return props.games
    .filter(
      (g) =>
        g.playtimeForeverMin >= DUSTY_MIN_MIN &&
        !!g.lastPlayed &&
        g.lastPlayed < cutoff
    )
    .sort((a, b) => b.playtimeForeverMin - a.playtimeForeverMin);
});

const shelf = ref<"backlog" | "dusty">("backlog");
const shelfExpanded = ref(false);
watch(shelf, () => (shelfExpanded.value = false));
const shelfRows = computed(() => {
  const all = shelf.value === "backlog" ? backlog.value : dusty.value;
  return shelfExpanded.value ? all : all.slice(0, 5);
});
const shelfMore = computed(
  () =>
    (shelf.value === "backlog" ? backlog.value : dusty.value).length -
    shelfRows.value.length
);

function lastPlayedLabel(sec?: number) {
  if (!sec) return "";
  return new Date(sec * 1000).toLocaleDateString(
    locale.value === "en" ? "en-US" : "tr-TR",
    { month: "short", year: "numeric" }
  );
}

/* ── Radar ────────────────────────────────────────────────────── */
const RADAR_PREVIEW = 12;
const showAllRadar = ref(false);

const discountByApp = computed(() => {
  const m = new Map<number, number>();
  for (const d of discounts.value.items) m.set(d.appId, d.discountPct);
  return m;
});

/** Radar’da var, Steam kütüphanesinde yok — indirimdekiler ve istek listesi önce */
const radarMissingRows = computed(() =>
  radarMatch.value.rows
    .filter((r) => !r.owned)
    .map((r) => ({
      ...r,
      discountPct: r.steamAppId ? discountByApp.value.get(r.steamAppId) || 0 : 0,
    }))
    .sort(
      (a, b) =>
        b.discountPct - a.discountPct ||
        Number(b.onWishlist) - Number(a.onWishlist) ||
        a.name.localeCompare(b.name, "tr")
    )
);
const radarVisible = computed(() =>
  showAllRadar.value
    ? radarMissingRows.value
    : radarMissingRows.value.slice(0, RADAR_PREVIEW)
);
const radarWishCount = computed(
  () => radarMissingRows.value.filter((r) => r.onWishlist).length
);
const radarSaleCount = computed(
  () => radarMissingRows.value.filter((r) => r.discountPct > 0).length
);

function radarCover(r: { steamAppId: number | null; imageUrl: string }) {
  return r.steamAppId ? steamHeaderUrl(r.steamAppId) : r.imageUrl;
}

/** Steam header yoksa radar kapağına düş */
function onRadarImgError(e: Event, fallback: string) {
  const img = e.target as HTMLImageElement;
  if (fallback && img.src !== fallback) img.src = fallback;
}

function onGameImgError(e: Event, g: SteamGame) {
  const img = e.target as HTMLImageElement;
  const urls = [g.headerUrl, ...(g.coverUrls || [])].filter(Boolean);
  const i = urls.indexOf(img.src);
  const next = urls[i + 1];
  if (next) img.src = next;
}

const yearShareText = computed(() => {
  const y = yearRecap.value;
  if (!y) return "";
  return tx("panel.steam.yearShareText")
    .replace("{year}", String(y.year))
    .replace("{games}", String(y.gamesTouched))
    .replace("{hours}", String(y.hoursApprox))
    .replace("{plat}", String(y.platinumInLibrary));
});

function friendRank(f: {
  gameId: string | null;
  personastate?: number;
}) {
  if (f.gameId) return 0;
  const st = f.personastate || 0;
  if (st >= 1) return 1;
  return 2;
}

const friendsSorted = computed(() =>
  [...(friendsLive.value.friends || [])].sort((a, b) => {
    const d = friendRank(a) - friendRank(b);
    if (d) return d;
    return a.personaname.localeCompare(b.personaname, "tr");
  })
);

function friendStatusLabel(f: {
  gameId: string | null;
  gameExtraInfo: string | null;
  personastate?: number;
}) {
  if (f.gameId) {
    return f.gameExtraInfo || tx("panel.steam.friendsInGame");
  }
  if ((f.personastate || 0) >= 1) return tx("panel.steam.friendsOnline");
  return tx("panel.steam.friendsOffline");
}

function friendProfileUrl(f: {
  steamId: string;
  profileurl: string | null;
}) {
  return (
    f.profileurl || `https://steamcommunity.com/profiles/${f.steamId}`
  );
}

watch(
  () =>
    [
      friendsLive.value.loading,
      friendsLive.value.playing.length,
      friendsLive.value.total,
    ] as const,
  ([loading, playingN, total]) => {
    if (!loading && total > 0 && playingN === 0) {
      showAllFriends.value = true;
    }
  }
);

async function copyYearCard() {
  try {
    await navigator.clipboard.writeText(yearShareText.value);
  } catch {
    /* ignore */
  }
}

async function boot() {
  loading.value = true;
  errorMsg.value = "";
  try {
    await refreshInsights({
      games: props.games,
      platinumCount: props.platinumCount,
      wishlist: props.wishlist,
    });
    booted.value = true;
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.steam.loadFail");
  } finally {
    loading.value = false;
  }
}

watch(
  () =>
    [props.ready, props.games.length, props.platinumCount, props.wishlist.length] as const,
  ([ready]) => {
    if (ready !== false) boot();
  },
  { immediate: true }
);
</script>

<template>
  <div class="si">
    <p class="si__sub">{{ tx("panel.steam.insightsSub") }}</p>

    <p v-if="errorMsg" class="si-msg">{{ errorMsg }}</p>

    <div v-if="loading && !booted" class="si-skel" aria-busy="true" aria-label="Loading">
      <div class="si-hero-row">
        <div class="si-skel__card si-skel__card--value">
          <span class="si-skel__shine" />
          <div class="si-skel__row">
            <i class="si-skel__ico" />
            <div class="si-skel__stack">
              <i class="si-skel__line si-skel__line--md" />
              <i class="si-skel__line si-skel__line--lg" />
            </div>
            <i class="si-skel__chip" />
          </div>
          <i class="si-skel__price" />
          <i class="si-skel__line si-skel__line--sm" />
        </div>
        <div class="si-skel__card si-skel__card--plat">
          <span class="si-skel__shine" />
          <i class="si-skel__ico" />
          <i class="si-skel__line si-skel__line--md" />
          <i class="si-skel__price si-skel__price--sm" />
          <i class="si-skel__line si-skel__line--sm" />
          <i class="si-skel__line si-skel__line--xs" />
        </div>
      </div>

      <div class="si-skel__card si-skel__card--wide">
        <span class="si-skel__shine" />
        <div class="si-skel__row">
          <i class="si-skel__ico" />
          <div class="si-skel__stack">
            <i class="si-skel__line si-skel__line--md" />
            <i class="si-skel__line si-skel__line--lg" />
          </div>
          <i class="si-skel__chip" />
        </div>
        <div class="si-skel__stats">
          <i /><i /><i />
        </div>
        <div class="si-skel__games">
          <div v-for="n in 5" :key="n" class="si-skel__game">
            <i class="si-skel__cover" />
            <i class="si-skel__line si-skel__line--sm" />
            <i class="si-skel__line si-skel__line--xs" />
          </div>
        </div>
      </div>

      <div class="si-skel__card si-skel__card--wide">
        <span class="si-skel__shine" />
        <div class="si-skel__row">
          <i class="si-skel__ico" />
          <div class="si-skel__stack">
            <i class="si-skel__line si-skel__line--md" />
            <i class="si-skel__line si-skel__line--lg" />
          </div>
        </div>
        <div class="si-skel__pills">
          <i v-for="n in 4" :key="n" />
        </div>
      </div>

      <div class="si-skel__card si-skel__card--wide">
        <span class="si-skel__shine" />
        <i class="si-skel__ico" />
        <i class="si-skel__line si-skel__line--md" />
        <div class="si-skel__games si-skel__games--dense">
          <div v-for="n in 6" :key="n" class="si-skel__game">
            <i class="si-skel__cover" />
            <i class="si-skel__line si-skel__line--sm" />
          </div>
        </div>
      </div>
    </div>

    <div v-else class="si-grid">
      <div class="si-hero-row">
        <!-- Platine en yakın: Özet'te olmayan, Steam'e özel ve aksiyon alınabilir -->
        <section class="si-card si-near">
          <div class="si-card__head-row">
            <div class="si-card__title-block">
              <div class="si-card__icon si-card__icon--gold">
                <v-icon icon="mdi-trophy-variant-outline" />
              </div>
              <div>
                <h2>{{ tx("panel.steam.nearTitle") }}</h2>
                <p class="si-card__hint">{{ tx("panel.steam.nearHint") }}</p>
              </div>
            </div>
            <span class="si-near__plat" :title="tx('panel.steam.platinum')">
              <v-icon icon="mdi-trophy" size="15" />
              {{ tx("panel.steam.nearPlat").replace("{n}", String(platinumCount)) }}
            </span>
          </div>

          <ul v-if="nearPlatinum.length" class="si-near__list">
            <li v-for="row in nearPlatinum" :key="row.game.appId" class="si-near__row">
              <div class="si-near__cover">
                <img
                  :src="row.game.headerUrl"
                  :alt="row.game.name"
                  loading="lazy"
                  @error="onGameImgError($event, row.game)"
                />
              </div>
              <div class="si-near__body">
                <div class="si-near__top">
                  <strong :title="row.game.name">{{ row.game.name }}</strong>
                  <span class="si-near__pct">{{ pctText(Math.floor(row.p.completionPct)) }}</span>
                </div>
                <div
                  class="si-near__bar"
                  role="progressbar"
                  :aria-valuenow="Math.floor(row.p.completionPct)"
                  aria-valuemin="0"
                  aria-valuemax="100"
                >
                  <span :style="{ width: `${row.p.completionPct}%` }" />
                </div>
                <em>
                  {{ row.p.unlocked }}/{{ row.p.total }} ·
                  {{
                    tx("panel.steam.nearLeft").replace(
                      "{n}",
                      String(row.p.total - row.p.unlocked)
                    )
                  }}
                </em>
              </div>
            </li>
          </ul>
          <p v-else-if="progressScanning || !progressKnown" class="si-card__muted si-near__empty">
            <v-progress-circular indeterminate size="16" width="2" />
            {{ tx("panel.steam.nearScanning") }}
          </p>
          <p v-else class="si-card__muted si-near__empty">
            {{ tx("panel.steam.nearEmpty") }}
          </p>

          <button type="button" class="si-card__link" @click="emit('open-tab', 'library')">
            {{ tx("panel.steam.nearCta") }}
            <v-icon icon="mdi-chevron-right" size="18" />
          </button>
        </section>

        <!-- Bekleyenler / Tozlananlar -->
        <section class="si-card si-shelf">
          <div class="si-shelf__seg" role="tablist">
            <button
              type="button"
              role="tab"
              :aria-selected="shelf === 'backlog'"
              :class="{ 'si-shelf__seg-btn--on': shelf === 'backlog' }"
              class="si-shelf__seg-btn"
              @click="shelf = 'backlog'"
            >
              {{ tx("panel.steam.backlogTitle") }}
              <span>{{ backlog.length }}</span>
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="shelf === 'dusty'"
              :class="{ 'si-shelf__seg-btn--on': shelf === 'dusty' }"
              class="si-shelf__seg-btn"
              @click="shelf = 'dusty'"
            >
              {{ tx("panel.steam.dustyTitle") }}
              <span>{{ dusty.length }}</span>
            </button>
          </div>

          <p class="si-card__hint">
            <template v-if="shelf === 'backlog'">
              {{
                backlog.length
                  ? tx("panel.steam.backlogMeta")
                      .replace("{p}", String(backlogPct))
                      .replace("{z}", String(backlogNever))
                  : tx("panel.steam.backlogHint")
              }}
            </template>
            <template v-else>{{ tx("panel.steam.dustyHint") }}</template>
          </p>

          <ul v-if="shelfRows.length" class="si-shelf__list" :class="{ 'si-shelf__list--open': shelfExpanded }">
            <li v-for="g in shelfRows" :key="g.appId">
              <img
                :src="g.headerUrl"
                :alt="g.name"
                loading="lazy"
                @error="onGameImgError($event, g)"
              />
              <div class="si-shelf__meta">
                <strong :title="g.name">{{ g.name }}</strong>
                <em v-if="shelf === 'backlog'">
                  {{
                    g.playtimeForeverMin
                      ? `${g.playtimeForeverMin} ${tx("panel.steam.minutes")}`
                      : tx("panel.steam.backlogNever")
                  }}
                </em>
                <em v-else>
                  {{ steamHours(g.playtimeForeverMin) }} {{ tx("panel.steam.hours") }} ·
                  {{ lastPlayedLabel(g.lastPlayed) }}
                </em>
              </div>
              <a
                class="si-shelf__play"
                :href="`steam://run/${g.appId}`"
                :title="tx('panel.steam.shelfPlay')"
                :aria-label="`${tx('panel.steam.shelfPlay')}: ${g.name}`"
              >
                <v-icon icon="mdi-play" size="18" />
              </a>
            </li>
          </ul>
          <p v-else class="si-card__muted si-near__empty">
            {{
              shelf === "backlog"
                ? tx("panel.steam.backlogEmpty")
                : tx("panel.steam.dustyEmpty")
            }}
          </p>

          <button
            v-if="shelfMore > 0 || shelfExpanded"
            type="button"
            class="si-card__link"
            @click="shelfExpanded = !shelfExpanded"
          >
            {{
              shelfExpanded
                ? tx("panel.steam.radarShowLess")
                : tx("panel.steam.shelfMore").replace("{n}", String(shelfMore))
            }}
            <v-icon :icon="shelfExpanded ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="18" />
          </button>
        </section>
      </div>

      <section v-if="yearRecap" class="si-card si-card--wide si-year">
        <div class="si-year__top">
          <div>
            <div class="si-card__icon"><v-icon icon="mdi-calendar-star" /></div>
            <h2>
              {{
                tx("panel.steam.yearTitle").replace(
                  "{year}",
                  String(yearRecap.year)
                )
              }}
            </h2>
            <p class="si-card__hint">{{ tx("panel.steam.yearHint") }}</p>
          </div>
          <button type="button" class="si-btn" @click="copyYearCard">
            <v-icon icon="mdi-content-copy" size="18" />
            {{ tx("panel.steam.yearCopy") }}
          </button>
        </div>
        <div class="si-year__stats" role="list">
          <div class="si-year__stat" role="listitem">
            <strong>{{ yearRecap.gamesTouched }}</strong>
            <span>{{ tx("panel.steam.yearGames") }}</span>
          </div>
          <div class="si-year__stat" role="listitem">
            <strong>{{ yearRecap.hoursApprox }}</strong>
            <span>{{ tx("panel.steam.hours") }}</span>
          </div>
          <div class="si-year__stat si-year__stat--plat" role="listitem">
            <strong>{{ yearRecap.platinumInLibrary }}</strong>
            <span>{{ tx("panel.steam.platinum") }}</span>
          </div>
        </div>
        <ul v-if="yearRecap.topGames.length" class="si-year__top-list">
          <li v-for="(g, i) in yearRecap.topGames" :key="g.appId">
            <span class="si-year__rank">#{{ i + 1 }}</span>
            <div class="si-year__cover">
              <img :src="g.headerUrl" :alt="g.name" />
            </div>
            <div class="si-year__meta">
              <strong :title="g.name">{{ g.name }}</strong>
              <em
                >{{ steamHours(g.playtimeForeverMin) }}
                {{ tx("panel.steam.hours") }}</em
              >
            </div>
          </li>
        </ul>
      </section>

      <section class="si-card si-card--wide si-friends-card">
        <div class="si-friends-card__head">
          <div class="si-card__title-block">
            <div class="si-card__icon"><v-icon icon="mdi-account-group" /></div>
            <div>
              <h2>{{ tx("panel.steam.friendsTitle") }}</h2>
              <p class="si-card__hint">{{ tx("panel.steam.friendsHint") }}</p>
            </div>
          </div>
          <button
            v-if="
              !friendsLive.loading &&
              !friendsLive.privateOrFail &&
              friendsLive.total > 0
            "
            type="button"
            class="si-friends-card__count"
            :class="{ 'si-friends-card__count--on': showAllFriends }"
            :aria-expanded="showAllFriends"
            @click="showAllFriends = !showAllFriends"
          >
            {{
              tx("panel.steam.friendsMeta").replace(
                "{n}",
                String(friendsLive.total)
              )
            }}
            <v-icon
              :icon="showAllFriends ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              size="16"
            />
          </button>
        </div>

        <p v-if="friendsLive.loading" class="si-card__muted">…</p>
        <p v-else-if="friendsLive.privateOrFail" class="si-card__meta">
          {{ tx("panel.steam.friendsPrivate") }}
        </p>
        <template v-else>
          <div v-if="!friendsLive.playing.length" class="si-friends-empty">
            <div class="si-friends-empty__ico" aria-hidden="true">
              <v-icon icon="mdi-gamepad-variant-outline" size="28" />
            </div>
            <div>
              <strong>{{ tx("panel.steam.friendsEmpty") }}</strong>
              <p>
                {{
                  tx("panel.steam.friendsEmptyHint").replace(
                    "{n}",
                    String(friendsLive.total)
                  )
                }}
              </p>
              <button
                v-if="friendsSorted.length && !showAllFriends"
                type="button"
                class="si-friends-empty__cta"
                @click="showAllFriends = true"
              >
                {{ tx("panel.steam.friendsShowAll") }}
                <v-icon icon="mdi-account-multiple-outline" size="16" />
              </button>
            </div>
          </div>
          <ul v-else class="si-friends">
            <li v-for="f in friendsLive.playing.slice(0, 12)" :key="f.steamId">
              <a
                class="si-friends__link"
                :href="friendProfileUrl(f)"
                target="_blank"
                rel="noopener noreferrer"
                :title="tx('panel.steam.friendsOpenProfile')"
              >
                <img v-if="f.avatarfull" :src="f.avatarfull" alt="" />
                <span v-else class="si-friends__av" aria-hidden="true">
                  {{ (f.personaname || "?").slice(0, 1) }}
                </span>
                <div>
                  <strong>{{ f.personaname }}</strong>
                  <em>
                    <span class="si-live" aria-hidden="true" />
                    {{ f.gameExtraInfo || tx("panel.steam.friendsPlayingNow") }}
                  </em>
                </div>
              </a>
            </li>
          </ul>

          <div v-if="showAllFriends && friendsSorted.length" class="si-friends-all">
            <div class="si-friends-all__head">
              <h3>{{ tx("panel.steam.friendsAll") }}</h3>
              <button
                type="button"
                class="si-friends-all__hide"
                @click="showAllFriends = false"
              >
                {{ tx("panel.steam.friendsHideAll") }}
              </button>
            </div>
            <ul class="si-friends si-friends--all">
              <li
                v-for="f in friendsSorted"
                :key="`all-${f.steamId}`"
                :class="{
                  'si-friends__item--live': !!f.gameId,
                  'si-friends__item--on': !f.gameId && (f.personastate || 0) >= 1,
                }"
              >
                <a
                  class="si-friends__link"
                  :href="friendProfileUrl(f)"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="tx('panel.steam.friendsOpenProfile')"
                >
                  <img v-if="f.avatarfull" :src="f.avatarfull" alt="" />
                  <span v-else class="si-friends__av" aria-hidden="true">
                    {{ (f.personaname || "?").slice(0, 1) }}
                  </span>
                  <div>
                    <strong>{{ f.personaname }}</strong>
                    <em>
                      <span
                        v-if="f.gameId"
                        class="si-live"
                        aria-hidden="true"
                      />
                      <span
                        v-else-if="(f.personastate || 0) >= 1"
                        class="si-dot si-dot--on"
                        aria-hidden="true"
                      />
                      <span v-else class="si-dot" aria-hidden="true" />
                      {{ friendStatusLabel(f) }}
                    </em>
                  </div>
                </a>
              </li>
            </ul>
          </div>
        </template>
      </section>

      <section class="si-card si-card--wide">
        <div class="si-card__head-row">
          <div class="si-card__title-block">
            <div class="si-card__icon"><v-icon icon="mdi-radar" /></div>
            <div>
              <h2>{{ tx("panel.steam.radarTitle") }}</h2>
              <p class="si-card__hint">{{ tx("panel.steam.radarHint") }}</p>
            </div>
          </div>
          <div v-if="!radarMatch.loading && radarMissingRows.length" class="si-radar__chips">
            <span class="si-value-chip">
              {{ tx("panel.steam.radarCount").replace("{n}", String(radarMissingRows.length)) }}
            </span>
            <span v-if="radarWishCount" class="si-value-chip">
              {{ tx("panel.steam.radarWishCount").replace("{n}", String(radarWishCount)) }}
            </span>
            <span v-if="radarSaleCount" class="si-value-chip si-value-chip--accent">
              {{ tx("panel.steam.radarSaleCount").replace("{n}", String(radarSaleCount)) }}
            </span>
          </div>
        </div>
        <p v-if="radarMatch.loading" class="si-card__muted">…</p>
        <template v-else>
          <ul v-if="radarMissingRows.length" class="si-match">
            <li v-for="r in radarVisible" :key="r.id">
              <component
                :is="r.steamAppId ? 'a' : 'div'"
                class="si-match__link"
                v-bind="
                  r.steamAppId
                    ? {
                        href: `https://store.steampowered.com/app/${r.steamAppId}`,
                        target: '_blank',
                        rel: 'noopener noreferrer',
                        title: tx('panel.steam.radarStore'),
                      }
                    : {}
                "
              >
                <div class="si-match__cover">
                  <img
                    class="si-match__img"
                    :src="radarCover(r)"
                    :alt="r.name"
                    loading="lazy"
                    @error="onRadarImgError($event, r.imageUrl)"
                  />
                  <span v-if="r.discountPct > 0" class="si-match__sale">
                    −{{ pctText(r.discountPct) }}
                  </span>
                </div>
                <div class="si-match__meta">
                  <strong :title="r.name">{{ r.name }}</strong>
                  <span v-if="r.onWishlist" class="si-pill">
                    <v-icon icon="mdi-heart" size="11" />
                    {{ tx("panel.steam.radarWish") }}
                  </span>
                </div>
              </component>
            </li>
          </ul>
          <p v-else class="si-card__meta">
            {{
              radarMatch.rows.length
                ? tx("panel.steam.radarAllOwned")
                : tx("panel.steam.radarEmpty")
            }}
          </p>
          <button
            v-if="radarMissingRows.length > RADAR_PREVIEW"
            type="button"
            class="si-radar__more"
            @click="showAllRadar = !showAllRadar"
          >
            {{
              showAllRadar
                ? tx("panel.steam.radarShowLess")
                : tx("panel.steam.radarShowAll").replace(
                    "{n}",
                    String(radarMissingRows.length)
                  )
            }}
            <v-icon :icon="showAllRadar ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
          </button>
        </template>
      </section>

    </div>
  </div>
</template>

<style scoped>
.si {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
}
.si__sub {
  margin: 0;
  color: var(--panel-muted, #64748b);
  font-size: 0.92rem;
  line-height: 1.45;
  max-width: 40rem;
}
.si-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.5rem 0.85rem;
  border-radius: 10px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #e8edf4);
  color: var(--panel-text, #0f172a);
  font-weight: 600;
  font-size: 0.88rem;
  text-decoration: none;
  cursor: pointer;
}
.si-msg {
  padding: 1rem;
  border-radius: 14px;
  border: 1px dashed var(--panel-border);
  color: var(--panel-muted);
  text-align: center;
}
.si-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 1rem;
}
.si-hero-row {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); /* ~col-8 / col-4 */
  gap: 1rem;
  align-items: stretch;
}
@media (max-width: 860px) {
  .si-hero-row {
    grid-template-columns: 1fr;
  }
}
.si-card {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 1.15rem 1.2rem 1.25rem;
  border-radius: 16px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.1));
  background: var(--panel-card, #0c1220);
  box-shadow: var(--panel-card-shadow, none);
  color: var(--panel-text, #e8eef7);
  position: relative;
  overflow: hidden;
}
.si-card--wide {
  grid-column: 1 / -1;
}
.si-skel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: 100%;
}
.si-skel__card {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 1.15rem 1.2rem 1.25rem;
  border-radius: 16px;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
  min-height: 8rem;
}
.si-skel__card--value {
  min-height: 13rem;
}
.si-skel__card--plat {
  min-height: 13rem;
}
.si-skel__card--wide {
  min-height: 14rem;
}
.si-skel__card--grow {
  flex: 1;
}
.si-skel__shine {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    110deg,
    transparent 20%,
    color-mix(in srgb, var(--panel-accent, #69f0ae) 10%, transparent) 48%,
    transparent 72%
  );
  background-size: 220% 100%;
  animation: si-skel-shine 1.35s ease-in-out infinite;
  pointer-events: none;
}
.si-skel__row {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
}
.si-skel__stack {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}
.si-skel__ico {
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 10px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 22%, transparent);
  flex-shrink: 0;
}
.si-skel__chip {
  width: 4.5rem;
  height: 1.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 18%, transparent);
  margin-left: auto;
  flex-shrink: 0;
}
.si-skel__line {
  display: block;
  height: 0.7rem;
  border-radius: 6px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 20%, transparent);
}
.si-skel__line--lg {
  width: 72%;
}
.si-skel__line--md {
  width: 42%;
}
.si-skel__line--sm {
  width: 55%;
}
.si-skel__line--xs {
  width: 28%;
  height: 0.55rem;
}
.si-skel__price {
  display: block;
  width: 55%;
  height: 2.6rem;
  margin-top: 0.55rem;
  border-radius: 10px;
  background: color-mix(in srgb, var(--panel-accent, #69f0ae) 18%, transparent);
}
.si-skel__price--sm {
  width: 35%;
  height: 2.1rem;
}
.si-skel__stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.65rem;
  margin-top: 0.35rem;
}
.si-skel__stats i {
  display: block;
  height: 4.2rem;
  border-radius: 12px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 14%, transparent);
}
.si-skel__games {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.35rem;
}
.si-skel__games--dense {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
}
@media (max-width: 1100px) {
  .si-skel__games {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 700px) {
  .si-skel__games,
  .si-skel__games--dense {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.si-skel__game {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  border-radius: 12px;
  overflow: hidden;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 10%, transparent);
  padding-bottom: 0.55rem;
}
.si-skel__cover {
  display: block;
  width: 100%;
  aspect-ratio: 460 / 215;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 22%, transparent);
}
.si-skel__game .si-skel__line {
  margin-inline: 0.55rem;
}
.si-skel__pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: 0.55rem;
}
.si-skel__pills i {
  width: 11rem;
  height: 3.4rem;
  border-radius: 12px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 16%, transparent);
}
@keyframes si-skel-shine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -80% 0;
  }
}
.si-card h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
}
.si-card__title-block {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  min-width: 0;
}
.si-card__title-block .si-card__hint {
  margin-top: 0.2rem;
}
.si-card__head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.si-card__foot {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.si-value-chips {
  flex-direction: row;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-items: center;
}
.si-value-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgb(15 23 42 / 0.14));
  background: var(--panel-soft, #f1f4f8);
  color: var(--panel-muted, #334155);
  font-size: 0.74rem;
  font-weight: 700;
  line-height: 1.25;
}
.si-value-chip--accent {
  border-color: color-mix(in srgb, var(--panel-accent) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent) 12%, var(--panel-soft));
  color: var(--panel-accent, #15803d);
}
.si-card__icon {
  display: inline-flex;
  width: 2.2rem;
  height: 2.2rem;
  align-items: center;
  justify-content: center;
  border-radius: 10px;
  background: var(--panel-icon-bg, rgb(16 185 129 / 0.12));
  color: var(--panel-accent, #059669);
  border: 1px solid var(--panel-icon-border, rgb(16 185 129 / 0.28));
}
.si-card__icon--gold {
  background: rgb(245 215 110 / 0.18);
  color: color-mix(in oklab, #ca8a04 var(--ck), #825700);
  border-color: rgb(202 138 4 / 0.35);
}
.si-card__hint,
.si-card__meta,
.si-card__note,
.si-card__muted {
  margin: 0;
  color: var(--panel-muted, #64748b);
  font-size: 0.86rem;
  line-height: 1.4;
}
.si-card__note {
  font-size: 0.78rem;
  opacity: 0.9;
}
.si-card__big {
  margin: 0.15rem 0;
  font-size: clamp(1.6rem, 3vw, 2.1rem);
  font-weight: 800;
  color: var(--panel-accent, #059669);
  letter-spacing: -0.02em;
}
.si-card__link {
  margin-top: auto;
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  color: var(--panel-accent, #059669);
  font-weight: 700;
  font-size: 0.88rem;
  text-decoration: none;
}
.si-year__top {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: flex-start;
}
.si-year__stats {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 0;
  margin: 0.75rem 0 0.35rem;
  padding: 0.85rem 0.35rem;
  border-radius: 14px;
  background: color-mix(in srgb, var(--panel-accent, #047857) 6%, var(--panel-soft, #f1f4f8));
  border: 1px solid color-mix(in srgb, var(--panel-accent, #047857) 16%, transparent);
}
.si-year__stat {
  flex: 1 1 5.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  padding: 0.35rem 0.75rem;
  text-align: center;
  border-right: 1px solid color-mix(in srgb, var(--panel-border, rgb(15 23 42 / 0.14)) 80%, transparent);
}
.si-year__stat:last-child {
  border-right: 0;
}
.si-year__stat strong {
  font-size: clamp(1.75rem, 3.5vw, 2.35rem);
  font-weight: 900;
  letter-spacing: -0.04em;
  line-height: 1;
  color: var(--panel-accent, #047857);
  font-variant-numeric: tabular-nums;
}
.si-year__stat--plat strong {
  color: color-mix(in oklab, #ca8a04 var(--ck), #825700);
}
:global(.panel-shell[data-theme="dark"] .si-year__stat--plat strong) {
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
}
.si-year__stat span {
  font-size: 0.72rem;
  color: var(--panel-muted);
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: none;
}
.si-year__top-list {
  list-style: none;
  margin: 0.85rem 0 0;
  padding: 0;
  display: grid;
  gap: 0.85rem;
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
@media (max-width: 1100px) {
  .si-year__top-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 700px) {
  .si-year__top-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.si-year__top-list li {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0;
  border-radius: 14px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
  overflow: hidden;
  position: relative;
}
.si-year__rank {
  position: absolute;
  top: 0.45rem;
  left: 0.45rem;
  z-index: 1;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  background: rgb(0 0 0 / 0.55);
  color: #eafff2;
  backdrop-filter: blur(4px);
}
.si-year__cover {
  width: 100%;
  aspect-ratio: 460 / 215;
  background: color-mix(in srgb, #0a1210 var(--dk), #fff);
  line-height: 0;
}
.si-year__cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.si-year__meta {
  padding: 0 0.7rem 0.75rem;
  min-width: 0;
}
.si-year__meta strong {
  display: block;
  font-size: 0.88rem;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.si-year__meta em {
  font-style: normal;
  font-size: 0.78rem;
  color: var(--panel-muted);
  font-weight: 600;
}
.si-friends-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}
.si-friends-card__count {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--panel-muted);
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    color 0.15s ease,
    background 0.15s ease;
}
.si-friends-card__count:hover,
.si-friends-card__count--on {
  color: var(--panel-accent);
  border-color: color-mix(in srgb, var(--panel-accent) 40%, transparent);
  background: color-mix(in srgb, var(--panel-accent) 10%, var(--panel-soft));
}
.si-friends-empty {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  margin-top: 0.85rem;
  padding: 1rem 1.1rem;
  border-radius: 14px;
  background: var(--panel-soft);
  border: 1px dashed var(--panel-border);
}
.si-friends-empty__ico {
  flex-shrink: 0;
  width: 3rem;
  height: 3rem;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--panel-icon-bg);
  color: var(--panel-accent);
  border: 1px solid var(--panel-icon-border);
}
.si-friends-empty strong {
  display: block;
  font-size: 0.98rem;
  margin-bottom: 0.2rem;
}
.si-friends-empty p {
  margin: 0;
  font-size: 0.84rem;
  color: var(--panel-muted);
  line-height: 1.4;
}
.si-friends-empty__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.65rem;
  padding: 0.4rem 0.75rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--panel-accent) 35%, transparent);
  background: color-mix(in srgb, var(--panel-accent) 12%, transparent);
  color: var(--panel-accent);
  font: inherit;
  font-size: 0.8rem;
  font-weight: 750;
  cursor: pointer;
}
.si-friends-empty__cta:hover {
  background: color-mix(in srgb, var(--panel-accent) 20%, transparent);
}
.si-friends,
.si-match,
.si-sales {
  list-style: none;
  margin: 0.85rem 0 0;
  padding: 0;
}
.si-friends {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 0.65rem;
}
.si-friends li,
.si-owner {
  display: flex;
  gap: 0.7rem;
  align-items: center;
}
.si-friends li {
  padding: 0;
  border-radius: 14px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
  min-width: 0;
  overflow: hidden;
}
.si-friends__link {
  display: flex;
  gap: 0.7rem;
  align-items: center;
  width: 100%;
  min-width: 0;
  padding: 0.7rem 0.8rem;
  color: inherit;
  text-decoration: none;
}
.si-friends__link:hover strong {
  color: var(--panel-accent);
}
.si-friends img,
.si-friends__av,
.si-owner img {
  width: 42px;
  height: 42px;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
}
.si-friends__av {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--panel-icon-bg);
  color: var(--panel-accent);
  font-weight: 800;
  font-size: 0.9rem;
}
.si-friends strong,
.si-owner strong {
  display: block;
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.si-friends em,
.si-owner em {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-style: normal;
  font-size: 0.78rem;
  color: var(--panel-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.si-friends li > div,
.si-friends__link > div,
.si-owner > div {
  min-width: 0;
}
.si-friends-all {
  margin-top: 1rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--panel-border);
}
.si-friends-all__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.55rem;
}
.si-friends-all__head h3 {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 800;
}
.si-friends-all__hide {
  border: 0;
  background: transparent;
  color: var(--panel-muted);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  padding: 0.2rem 0.35rem;
}
.si-friends-all__hide:hover {
  color: var(--panel-accent);
}
.si-friends--all {
  margin-top: 0;
  max-height: 22rem;
  overflow: auto;
  padding-right: 0.15rem;
}
.si-friends__item--live {
  border-color: color-mix(in srgb, #22c55e 45%, var(--panel-border));
}
.si-friends__item--on {
  border-color: color-mix(in srgb, var(--panel-accent) 35%, var(--panel-border));
}
.si-live {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #22c55e;
  box-shadow: 0 0 0 3px rgb(34 197 94 / 0.25);
  flex-shrink: 0;
}
.si-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-muted) 55%, transparent);
  flex-shrink: 0;
}
.si-dot--on {
  background: var(--panel-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--panel-accent) 22%, transparent);
}
.si-match {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 0.7rem;
  margin-top: 0.85rem;
}
.si-match li {
  padding: 0;
  overflow: hidden;
  border-radius: 12px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
  min-width: 0;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.si-match li:hover {
  border-color: color-mix(in srgb, var(--panel-accent) 40%, transparent);
  transform: translateY(-1px);
}
.si-match__link {
  display: flex;
  flex-direction: column;
  height: 100%;
  color: inherit;
  text-decoration: none;
}
.si-match__cover {
  position: relative;
  aspect-ratio: 460 / 215;
  background: color-mix(in srgb, var(--panel-soft) 70%, #000);
  overflow: hidden;
  line-height: 0;
}
.si-match__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center 25%;
  display: block;
  transition: transform 0.25s ease;
}
.si-match li:hover .si-match__img {
  transform: scale(1.04);
}
.si-match__sale {
  position: absolute;
  top: 0.4rem;
  right: 0.4rem;
  padding: 0.2rem 0.45rem;
  border-radius: 6px;
  background: #4c6b22;
  color: #beee11;
  font-size: 0.74rem;
  font-weight: 900;
  line-height: 1;
}
.si-match__meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.3rem;
  padding: 0.5rem 0.6rem 0.6rem;
  min-width: 0;
}
.si-match__meta strong {
  display: block;
  width: 100%;
  font-size: 0.84rem;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.si-match__meta .si-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: color-mix(in oklab, #f472b6 var(--ck), #a1286e);
  border-color: color-mix(in srgb, #f472b6 35%, transparent);
  background: color-mix(in srgb, #f472b6 10%, transparent);
}
.si-radar__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  justify-content: flex-end;
}
.si-radar__more {
  align-self: center;
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin-top: 0.75rem;
  padding: 0.45rem 0.95rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border);
  background: var(--panel-soft);
  color: var(--panel-text);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}
.si-radar__more:hover {
  color: var(--panel-accent);
  border-color: color-mix(in srgb, var(--panel-accent) 40%, transparent);
}

/* ── Platine en yakın ── */
.si-near {
  min-height: 16rem;
  background:
    radial-gradient(
      100% 80% at 100% 0%,
      rgb(245 215 110 / 0.1),
      transparent 55%
    ),
    var(--panel-card, #0c1220);
}
.si-near__plat {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 800;
  color: color-mix(in oklab, #ca8a04 var(--ck), #825700);
  background: rgb(245 215 110 / 0.14);
  border: 1px solid rgb(202 138 4 / 0.35);
}
:global(.panel-shell[data-theme="dark"] .si-near__plat) {
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
}
.si-near__list {
  list-style: none;
  margin: 0.5rem 0 0.25rem;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.6rem;
}
@media (max-width: 1100px) {
  .si-near__list {
    grid-template-columns: 1fr;
  }
}
.si-near__row {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.5rem;
  border-radius: 12px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
  min-width: 0;
}
.si-near__cover {
  flex-shrink: 0;
  width: 96px;
  aspect-ratio: 460 / 215;
  border-radius: 8px;
  overflow: hidden;
  background: color-mix(in srgb, #0a1210 var(--dk), #fff);
  line-height: 0;
}
.si-near__cover img,
.si-shelf__list img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.si-near__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.si-near__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}
.si-near__top strong {
  font-size: 0.86rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.si-near__pct {
  flex-shrink: 0;
  font-size: 0.85rem;
  font-weight: 900;
  color: color-mix(in oklab, #ca8a04 var(--ck), #825700);
  font-variant-numeric: tabular-nums;
}
:global(.panel-shell[data-theme="dark"] .si-near__pct) {
  color: color-mix(in oklab, #f5d76e var(--ck), #735f06);
}
.si-near__bar {
  height: 6px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 22%, transparent);
  overflow: hidden;
}
.si-near__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--panel-accent, #69f0ae), #f5d76e);
}
.si-near__body em {
  font-style: normal;
  font-size: 0.74rem;
  color: var(--panel-muted);
  font-weight: 600;
}
.si-near__empty {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  justify-content: center;
  padding: 1.25rem 0.5rem;
  text-align: center;
}
button.si-card__link {
  align-self: flex-start;
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  font-weight: 700;
  font-size: 0.88rem;
  cursor: pointer;
}

/* ── Bekleyenler / Tozlananlar ── */
.si-shelf {
  min-height: 16rem;
}
.si-shelf__seg {
  display: flex;
  padding: 0.2rem;
  gap: 0.2rem;
  border-radius: 12px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
}
.si-shelf__seg-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.45rem 0.5rem;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--panel-muted);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 800;
  cursor: pointer;
}
.si-shelf__seg-btn span {
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  font-size: 0.72rem;
  background: color-mix(in srgb, var(--panel-muted, #94a3b8) 18%, transparent);
}
.si-shelf__seg-btn--on {
  background: var(--panel-card, #0c1220);
  color: var(--panel-text);
  box-shadow: 0 1px 3px rgb(0 0 0 / calc(0.2 * var(--sh)));
}
.si-shelf__seg-btn--on span {
  background: var(--panel-icon-bg);
  color: var(--panel-accent);
}
.si-shelf > .si-card__hint {
  margin-top: 0.25rem;
}
.si-shelf__list {
  list-style: none;
  margin: 0.2rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.si-shelf__list--open {
  max-height: 19rem;
  overflow-y: auto;
  padding-right: 0.2rem;
}
.si-shelf__list li {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.3rem;
  border-radius: 10px;
  min-width: 0;
}
.si-shelf__list li:hover {
  background: var(--panel-soft);
}
.si-shelf__list img {
  flex-shrink: 0;
  width: 72px;
  height: auto;
  aspect-ratio: 460 / 215;
  border-radius: 6px;
  background: color-mix(in srgb, #0a1210 var(--dk), #fff);
}
.si-shelf__meta {
  flex: 1;
  min-width: 0;
}
.si-shelf__meta strong {
  display: block;
  font-size: 0.84rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.si-shelf__meta em {
  font-style: normal;
  font-size: 0.74rem;
  color: var(--panel-muted);
  font-weight: 600;
}
.si-shelf__play {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 999px;
  color: var(--panel-accent);
  background: var(--panel-icon-bg);
  border: 1px solid var(--panel-icon-border);
  opacity: 0;
  transition: opacity 0.15s ease;
}
.si-shelf__list li:hover .si-shelf__play,
.si-shelf__play:focus-visible {
  opacity: 1;
}
@media (hover: none) {
  .si-shelf__play {
    opacity: 1;
  }
}
.si-match--ok {
  border-color: color-mix(in srgb, var(--panel-accent) 35%, transparent);
}
.si-pill {
  flex-shrink: 0;
  padding: 0.2rem 0.5rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 800;
  background: var(--panel-soft);
  color: var(--panel-muted);
  border: 1px solid var(--panel-border);
}
.si-pill--ok {
  background: var(--panel-icon-bg);
  color: var(--panel-accent);
  border-color: var(--panel-icon-border);
}
.si-sales li {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.45rem 0.55rem;
  border-radius: 12px;
  background: var(--panel-soft);
  border: 1px solid var(--panel-border);
}
.si-sales img {
  width: 96px;
  height: 45px;
  object-fit: cover;
  border-radius: 8px;
}
.si-sales__meta {
  flex: 1;
  min-width: 0;
}
.si-sales__meta strong {
  display: block;
  font-size: 0.88rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.si-sales__meta em {
  font-style: normal;
  font-size: 0.75rem;
  color: var(--panel-muted);
}
.si-sales__pct {
  font-weight: 800;
  color: color-mix(in oklab, #059669 var(--gk), var(--gt));
  font-size: 0.95rem;
}
.si-sales__link {
  color: var(--panel-muted);
}
</style>
