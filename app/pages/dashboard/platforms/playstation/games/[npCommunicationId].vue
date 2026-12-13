<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/useAppLocale";
import { usePsnAuth } from "~/composables/usePsnAuth";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const route = useRoute();
const { tx, locale } = useAppLocale();
const { linked, authBody, persistRefreshed } = usePsnAuth();

const npCommunicationId = computed(() =>
  decodeURIComponent(String(route.params.npCommunicationId || ""))
);
const gameName = computed(() => String(route.query.name || npCommunicationId.value));
const npServiceName = computed(() => String(route.query.service || "") || null);
const platform = computed(() => String(route.query.platform || ""));

useSeoMeta({
  title: () => `${gameName.value} · PSN | npmrungame`,
  robots: "noindex, nofollow",
});

type TrophyRow = {
  trophyId: number;
  trophyName: string | null;
  trophyDetail: string | null;
  trophyType: string;
  trophyIconUrl: string | null;
  trophyHidden: boolean;
  earned: boolean;
  earnedDateTime: string | null;
  trophyEarnedRate: string | null;
};

const loading = ref(true);
const errorMsg = ref("");
const trophies = ref<TrophyRow[]>([]);
const progressPct = ref(0);
const earnedCounts = ref({ bronze: 0, silver: 0, gold: 0, platinum: 0 });
const filter = ref<"all" | "earned" | "missing">("all");
const medalFilter = ref<"platinum" | "gold" | "silver" | "bronze" | null>(
  null
);
const trophySearch = ref("");

const typeCounts = computed(() => {
  const c = { bronze: 0, silver: 0, gold: 0, platinum: 0 };
  for (const t of trophies.value) {
    const typ = String(t.trophyType || "").toLowerCase();
    if (typ === "platinum") c.platinum += 1;
    else if (typ === "gold") c.gold += 1;
    else if (typ === "silver") c.silver += 1;
    else if (typ === "bronze") c.bronze += 1;
  }
  return c;
});

const totalTrophies = computed(() => trophies.value.length);
const earnedTotal = computed(
  () => trophies.value.filter((t) => t.earned).length
);
const achPct = computed(() =>
  totalTrophies.value
    ? Math.round((earnedTotal.value / totalTrophies.value) * 100)
    : 0
);

function toggleMedal(type: "platinum" | "gold" | "silver" | "bronze") {
  medalFilter.value = medalFilter.value === type ? null : type;
}

const visible = computed(() => {
  const q = trophySearch.value.trim().toLocaleLowerCase("tr");
  return trophies.value.filter((t) => {
    if (filter.value === "earned" && !t.earned) return false;
    if (filter.value === "missing" && t.earned) return false;
    if (
      medalFilter.value &&
      String(t.trophyType || "").toLowerCase() !== medalFilter.value
    ) {
      return false;
    }
    if (!q) return true;
    const name = String(t.trophyName || "").toLocaleLowerCase("tr");
    const detail = String(t.trophyDetail || "").toLocaleLowerCase("tr");
    const hiddenLabel = tx("panel.psn.hiddenTrophy").toLocaleLowerCase("tr");
    if (t.trophyHidden && !t.earned) {
      return hiddenLabel.includes(q) || name.includes(q) || detail.includes(q);
    }
    return name.includes(q) || detail.includes(q);
  });
});

function typeColor(t: string) {
  if (t === "platinum") return "#e5e4e2";
  if (t === "gold") return "#ffd700";
  if (t === "silver") return "#c0c0c0";
  return "#cd7f32";
}

function typeLabel(t: string) {
  if (t === "platinum") return tx("panel.psn.trophyPlatinum");
  if (t === "gold") return tx("panel.psn.trophyGold");
  if (t === "silver") return tx("panel.psn.trophySilver");
  if (t === "bronze") return tx("panel.psn.trophyBronze");
  return t;
}

function canShowTrophyGuide(t: TrophyRow) {
  if (t.earned) return false;
  if (t.trophyHidden) return false;
  return String(t.trophyName || "").trim().length >= 2;
}

function youtubeGuideUrl(trophyName: string) {
  const game = gameName.value || "";
  const q = [game, trophyName, "how to unlock", "trophy guide"]
    .filter(Boolean)
    .join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}

function formatEarnedAt(raw: string | null | undefined) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const d = new Date(s);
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

async function load() {
  if (!linked.value || !authBody().accessToken) {
    loading.value = false;
    return;
  }
  loading.value = true;
  errorMsg.value = "";
  try {
    const res = await $fetch<{
      success: boolean;
      data?: {
        trophies?: TrophyRow[];
        progressPct?: number;
        earnedCounts?: typeof earnedCounts.value;
      };
      refreshedToken?: any;
    }>("/api/psn/title-trophies", {
      method: "POST",
      body: {
        ...authBody(),
        npCommunicationId: npCommunicationId.value,
        npServiceName: npServiceName.value,
      },
    });
    await persistRefreshed(res.refreshedToken);
    trophies.value = res.data?.trophies || [];
    progressPct.value = Number(res.data?.progressPct || 0);
    earnedCounts.value = res.data?.earnedCounts || earnedCounts.value;
  } catch (e: any) {
    errorMsg.value =
      e?.data?.message || e?.message || tx("panel.psn.trophiesFail");
    trophies.value = [];
  } finally {
    loading.value = false;
  }
}

watch(
  () => npCommunicationId.value,
  () => load(),
  { immediate: true }
);

watch(locale, () => {
  if (linked.value) load();
});
</script>

<template>
  <div class="psn-game">
    <NuxtLink to="/dashboard/platforms/playstation" class="psn-game__back">
      <v-icon icon="mdi-chevron-left" size="18" />
      {{ tx("panel.psn.backHub") }}
    </NuxtLink>

    <header class="psn-game__head">
      <PanelPageTitle :text="gameName" />
      <div class="psn-game__meta">
        <span v-if="platform" class="psn-meta-chip">
          <v-icon icon="mdi-sony-playstation" size="15" />
          {{ platform }}
        </span>
        <span class="psn-meta-chip">
          <v-icon icon="mdi-percent-outline" size="15" />
          {{ progressPct }}%
        </span>
      </div>
      <div
        v-if="totalTrophies > 0"
        class="psn-game__ach"
        role="progressbar"
        :aria-valuemin="0"
        :aria-valuemax="totalTrophies"
        :aria-valuenow="earnedTotal"
      >
        <div class="psn-game__ach-row">
          <span>
            {{
              tx("panel.psn.achProgress")
                .replace("{a}", String(earnedTotal))
                .replace("{t}", String(totalTrophies))
            }}
          </span>
          <strong>{{ achPct }}%</strong>
        </div>
        <div class="psn-game__ach-bar">
          <span :style="{ width: achPct + '%' }" />
        </div>
      </div>
      <div class="psn-game__tstats" role="group" :aria-label="tx('panel.psn.medalFilters')">
        <button
          type="button"
          class="psn-tchip psn-tchip--pt"
          :class="{ on: medalFilter === 'platinum' }"
          :aria-pressed="medalFilter === 'platinum'"
          @click="toggleMedal('platinum')"
        >
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.platinum }}</strong>
          <em>{{ tx("panel.psn.trophyPlatinum") }}</em>
          <small>/{{ typeCounts.platinum }}</small>
        </button>
        <button
          type="button"
          class="psn-tchip psn-tchip--g"
          :class="{ on: medalFilter === 'gold' }"
          :aria-pressed="medalFilter === 'gold'"
          @click="toggleMedal('gold')"
        >
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.gold }}</strong>
          <em>{{ tx("panel.psn.trophyGold") }}</em>
          <small>/{{ typeCounts.gold }}</small>
        </button>
        <button
          type="button"
          class="psn-tchip psn-tchip--s"
          :class="{ on: medalFilter === 'silver' }"
          :aria-pressed="medalFilter === 'silver'"
          @click="toggleMedal('silver')"
        >
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.silver }}</strong>
          <em>{{ tx("panel.psn.trophySilver") }}</em>
          <small>/{{ typeCounts.silver }}</small>
        </button>
        <button
          type="button"
          class="psn-tchip psn-tchip--b"
          :class="{ on: medalFilter === 'bronze' }"
          :aria-pressed="medalFilter === 'bronze'"
          @click="toggleMedal('bronze')"
        >
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.bronze }}</strong>
          <em>{{ tx("panel.psn.trophyBronze") }}</em>
          <small>/{{ typeCounts.bronze }}</small>
        </button>
      </div>
    </header>

    <p v-if="errorMsg" class="psn-game__err">{{ errorMsg }}</p>

    <div class="psn-game__toolbar">
      <div class="psn-game__filters">
        <button
          type="button"
          :class="{ on: filter === 'all' }"
          @click="filter = 'all'"
        >
          <v-icon icon="mdi-view-list-outline" size="16" />
          {{ tx("panel.psn.filterAll") }}
        </button>
        <button
          type="button"
          :class="{ on: filter === 'earned' }"
          @click="filter = 'earned'"
        >
          <v-icon icon="mdi-check-circle-outline" size="16" />
          {{ tx("panel.psn.filterEarned") }}
        </button>
        <button
          type="button"
          :class="{ on: filter === 'missing' }"
          @click="filter = 'missing'"
        >
          <v-icon icon="mdi-lock-outline" size="16" />
          {{ tx("panel.psn.filterMissing") }}
        </button>
      </div>
      <label class="psn-game__search">
        <v-icon icon="mdi-magnify" size="18" />
        <input
          v-model="trophySearch"
          type="search"
          :placeholder="tx('panel.psn.trophySearch')"
          autocomplete="off"
        />
      </label>
    </div>

    <div v-if="loading" class="psn-game__loading">
      <v-progress-circular indeterminate size="28" width="2" color="#0070d1" />
    </div>

    <ul v-else class="psn-trophy-list">
      <li
        v-for="t in visible"
        :key="t.trophyId"
        class="psn-trophy"
        :class="{ 'psn-trophy--earned': t.earned }"
      >
        <img
          v-if="t.trophyIconUrl"
          :src="t.trophyIconUrl"
          alt=""
          loading="lazy"
          referrerpolicy="no-referrer"
        />
        <span v-else class="psn-trophy__ph" />
        <div class="psn-trophy__body">
          <strong>
            {{
              t.trophyHidden && !t.earned
                ? tx("panel.psn.hiddenTrophy")
                : t.trophyName || `#${t.trophyId}`
            }}
          </strong>
          <p v-if="!(t.trophyHidden && !t.earned)">{{ t.trophyDetail }}</p>
          <time
            v-if="t.earned && formatEarnedAt(t.earnedDateTime)"
            class="psn-trophy__when"
            :datetime="t.earnedDateTime || undefined"
          >
            <v-icon icon="mdi-calendar-check" size="13" />
            {{
              tx("panel.psn.earnedAt").replace(
                "{date}",
                formatEarnedAt(t.earnedDateTime)
              )
            }}
          </time>
          <a
            v-if="canShowTrophyGuide(t)"
            class="psn-trophy__yt"
            :href="youtubeGuideUrl(t.trophyName || '')"
            target="_blank"
            rel="noopener noreferrer"
            :title="tx('panel.home.missedAch.ytTitle')"
          >
            <v-icon icon="mdi-youtube" size="15" />
            {{ tx("panel.home.missedAch.ytCta") }}
          </a>
          <small>
            <em :style="{ color: typeColor(t.trophyType) }">
              <v-icon icon="mdi-trophy" size="12" />
              {{ typeLabel(t.trophyType) }}
            </em>
            <template v-if="t.trophyEarnedRate">
              · {{ t.trophyEarnedRate }}%
            </template>
          </small>
        </div>
        <v-icon
          v-if="t.earned"
          icon="mdi-check-circle"
          size="20"
          color="#69f0ae"
        />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.psn-game {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding-bottom: 2rem;
}

.psn-game__back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: #7ec8ff;
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}

.psn-game__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}

.psn-meta-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgba(126, 200, 255, 0.28);
  background: rgba(0, 112, 209, 0.12);
  color: #9fd4ff;
  font-size: 0.74rem;
  font-weight: 750;
}

.psn-game__ach {
  margin-top: 0.7rem;
  max-width: 28rem;
}

.psn-game__ach-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
  font-size: 0.78rem;
  font-weight: 750;
  color: #cbd5e1;
}

.psn-game__ach-row strong {
  color: #7ec8ff;
  font-weight: 900;
}

.psn-game__ach-bar {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
}

.psn-game__ach-bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #0070d1, #7ec8ff);
  transition: width 0.4s ease;
}

.psn-game__tstats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}

.psn-tchip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 1.85rem;
  padding: 0.28rem 0.7rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(8, 12, 22, 0.55);
  color: inherit;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    border-color 0.12s ease,
    box-shadow 0.12s ease,
    background 0.12s ease,
    transform 0.12s ease;
}

.psn-tchip strong {
  font-weight: 900;
  letter-spacing: -0.02em;
}

.psn-tchip em {
  font-style: normal;
  opacity: 0.88;
}

.psn-tchip small {
  opacity: 0.55;
  font-size: 0.68rem;
  font-weight: 700;
}

.psn-tchip--pt {
  color: #e8e8e8;
  border-color: rgba(232, 232, 232, 0.28);
}
.psn-tchip--g {
  color: #ffd700;
  border-color: rgba(255, 215, 0, 0.3);
  background: rgba(255, 215, 0, 0.08);
}
.psn-tchip--s {
  color: #c0c0c0;
  border-color: rgba(192, 192, 192, 0.28);
}
.psn-tchip--b {
  color: #cd7f32;
  border-color: rgba(205, 127, 50, 0.32);
  background: rgba(205, 127, 50, 0.08);
}

.psn-tchip.on {
  box-shadow: 0 0 0 2px rgba(105, 240, 174, 0.35);
  transform: translateY(-1px);
}

.psn-tchip--pt.on {
  border-color: rgba(232, 232, 232, 0.7);
  background: rgba(232, 232, 232, 0.14);
}
.psn-tchip--g.on {
  border-color: rgba(255, 215, 0, 0.75);
  background: rgba(255, 215, 0, 0.18);
}
.psn-tchip--s.on {
  border-color: rgba(192, 192, 192, 0.7);
  background: rgba(192, 192, 192, 0.16);
}
.psn-tchip--b.on {
  border-color: rgba(205, 127, 50, 0.75);
  background: rgba(205, 127, 50, 0.18);
}

.psn-game__err {
  color: #f87171;
  font-weight: 650;
}

.psn-game__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 0.85rem;
  margin: 0.9rem 0;
}

.psn-game__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.psn-game__search {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1 1 14rem;
  max-width: 22rem;
  min-height: 2.35rem;
  padding: 0.35rem 0.75rem 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgba(126, 200, 255, 0.28);
  background: rgba(8, 12, 22, 0.65);
  color: #9fd4ff;
}

.psn-game__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #e2e8f0;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
}

.psn-game__search input::placeholder {
  color: #64748b;
}

.psn-game__filters button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 999px;
  padding: 0.4rem 0.85rem;
  background: rgba(15, 23, 42, 0.45);
  color: #94a3b8;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
  transition:
    background 0.12s ease,
    border-color 0.12s ease,
    color 0.12s ease,
    box-shadow 0.12s ease;
}

.psn-game__filters button.on {
  border-color: #0070d1;
  background: linear-gradient(180deg, #0b7ad8 0%, #005bab 100%);
  color: #fff;
  box-shadow:
    0 0 0 2px rgba(102, 192, 244, 0.35),
    0 6px 14px rgba(0, 112, 209, 0.28);
}

.psn-game__loading {
  padding: 2rem;
  display: grid;
  place-items: center;
}

.psn-trophy-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}

@media (min-width: 700px) {
  .psn-trophy-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 1100px) {
  .psn-trophy-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.psn-trophy {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  column-gap: 0.95rem;
  align-items: start;
  min-height: 100%;
  padding: 0.9rem 1rem;
  border-radius: 14px;
  border: 1px solid rgba(148, 163, 184, 0.14);
  background: #101418;
  opacity: 0.72;
}

.psn-trophy--earned {
  opacity: 1;
  border-color: rgba(148, 163, 184, 0.22);
  background: #12161c;
}

.psn-trophy img,
.psn-trophy__ph {
  width: 72px;
  height: 72px;
  border-radius: 12px;
  object-fit: contain;
  background: #000;
  flex-shrink: 0;
}

.psn-trophy__ph {
  background: rgba(0, 112, 209, 0.15);
}

.psn-trophy__body {
  min-width: 0;
}

.psn-trophy__body strong {
  display: block;
  font-size: 0.88rem;
  line-height: 1.25;
}

.psn-trophy__body p {
  margin: 0.2rem 0 0;
  color: #94a3b8;
  font-size: 0.75rem;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.psn-trophy__when {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.35rem;
  color: #69f0ae;
  font-size: 0.72rem;
  font-weight: 750;
  line-height: 1.2;
}

.psn-trophy__yt {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.4rem;
  padding: 0.22rem 0.5rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, #ff0033 35%, transparent);
  background: color-mix(in srgb, #ff0033 10%, transparent);
  color: #ff8a9b;
  font-size: 0.7rem;
  font-weight: 750;
  text-decoration: none;
  line-height: 1.2;
}

.psn-trophy__yt:hover {
  color: #fff;
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}

.psn-trophy__body small {
  display: block;
  margin-top: 0.2rem;
  color: #64748b;
  font-size: 0.7rem;
}

.psn-trophy__body em {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-style: normal;
  font-weight: 800;
}
</style>
