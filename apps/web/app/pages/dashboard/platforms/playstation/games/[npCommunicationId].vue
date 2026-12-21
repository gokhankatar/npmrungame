<script setup lang="ts">
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import AchievementGauge from "~/components/panel/AchievementGauge.vue";
import GameStoryBars from "~/components/panel/GameStoryBars.vue";
import AchievementCardSkeleton from "~/components/panel/AchievementCardSkeleton.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePsnAuth } from "~/composables/platforms/usePsnAuth";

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
const coverImg = computed(() => String(route.query.img || "") || null);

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
  const rows = trophies.value.filter((t) => {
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
  // Kazanılanlar üstte, en son kazanılan ilk (Steam / Epic / Xbox ile aynı);
  // kazanılmayanlar PSN sırasını korur (sort stabil).
  return rows.sort((a, b) => {
    if (a.earned !== b.earned) return a.earned ? -1 : 1;
    if (!a.earned) return 0;
    const ta = a.earnedDateTime ? Date.parse(a.earnedDateTime) || 0 : 0;
    const tb = b.earnedDateTime ? Date.parse(b.earnedDateTime) || 0 : 0;
    return tb - ta;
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

function typeKey(t: string) {
  const k = String(t || "").toLowerCase();
  if (k === "platinum" || k === "gold" || k === "silver" || k === "bronze") {
    return k;
  }
  return "bronze";
}

/** PSN earned rate → enderlik etiketi */
function rarityLabel(rateRaw: string | null | undefined) {
  const n = Number(String(rateRaw || "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (n <= 1) return tx("panel.psn.rarity.ultra");
  if (n <= 5) return tx("panel.psn.rarity.very");
  if (n <= 20) return tx("panel.psn.rarity.rare");
  return tx("panel.psn.rarity.common");
}

function rarityPlayers(rateRaw: string | null | undefined) {
  const n = Number(String(rateRaw || "").replace(",", "."));
  if (!Number.isFinite(n)) return "";
  const pct = n < 10 ? n.toFixed(1).replace(/\.0$/, "") : String(Math.round(n));
  return tx("panel.psn.rarityPlayers").replace("{pct}", pct);
}

function ratePctLabel(rateRaw: string | null | undefined) {
  const n = Number(String(rateRaw || "").replace(",", "."));
  if (!Number.isFinite(n)) return "";
  return n < 10 ? n.toFixed(1).replace(/\.0$/, "") : String(Math.round(n));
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

    <header class="psn-game__head psn-game__head--art k-dark">
      <PlatformHeroArt :game="gameName" :fallback="coverImg" tint="#2f8fff" fade />
      <h1 class="psn-game__name">{{ gameName }}</h1>
      <div class="psn-game__meta">
        <span v-if="platform" class="psn-meta-chip">
          <v-icon icon="mdi-sony-playstation" size="15" />
          {{ platform }}
        </span>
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
      <GameStoryBars :name="gameName" platform="psn" tint="#3b9bff" />
      <AchievementGauge v-if="totalTrophies > 0" class="psn-gauge" :pct="achPct" :done="earnedTotal" :total="totalTrophies" color="#3b9bff" />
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

    <AchievementCardSkeleton v-if="loading" />

    <ul v-else class="psn-trophy-list">
      <li
        v-for="t in visible"
        :key="t.trophyId"
        class="psn-trophy"
        :class="[
          `psn-trophy--${typeKey(t.trophyType)}`,
          { 'psn-trophy--earned': t.earned },
        ]"
      >
        <div class="psn-trophy__main">
          <div class="psn-trophy__icon">
            <img
              v-if="t.trophyIconUrl"
              :src="t.trophyIconUrl"
              alt=""
              loading="lazy"
              referrerpolicy="no-referrer"
            />
            <span v-else class="psn-trophy__ph" />
            <span v-if="ratePctLabel(t.trophyEarnedRate)" class="psn-trophy__rate">
              {{ pctText(ratePctLabel(t.trophyEarnedRate)) }}
            </span>
          </div>

          <div class="psn-trophy__body">
            <div class="psn-trophy__title-row">
              <strong>
                {{
                  t.trophyHidden && !t.earned
                    ? tx("panel.psn.hiddenTrophy")
                    : t.trophyName || `#${t.trophyId}`
                }}
              </strong>
              <v-icon
                v-if="t.earned"
                icon="mdi-check-circle"
                size="18"
                color="#69f0ae"
              />
            </div>

            <div class="psn-trophy__meta">
              <span
                class="psn-trophy__medal"
                :style="{ color: `color-mix(in oklab, ${typeColor(t.trophyType)} var(--tk), #0b1220)` }"
              >
                <v-icon icon="mdi-trophy" size="14" />
                {{ typeLabel(t.trophyType) }}
              </span>
              <span
                v-if="t.trophyEarnedRate && rarityLabel(t.trophyEarnedRate)"
                class="psn-trophy__rarity"
              >
                <v-icon icon="mdi-triangle" size="11" />
                {{ rarityLabel(t.trophyEarnedRate) }}
                <template v-if="rarityPlayers(t.trophyEarnedRate)">
                  · {{ rarityPlayers(t.trophyEarnedRate) }}
                </template>
              </span>
            </div>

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
          </div>
        </div>

        <aside class="psn-trophy__side" aria-label="trophy detail">
          <div class="psn-trophy__side-medal">
            <v-icon icon="mdi-trophy" size="22" />
            <em>{{ typeLabel(t.trophyType) }}</em>
          </div>
          <p
            v-if="!(t.trophyHidden && !t.earned) && t.trophyDetail"
            class="psn-trophy__side-desc"
          >
            {{ t.trophyDetail }}
          </p>
          <p v-else-if="t.trophyHidden && !t.earned" class="psn-trophy__side-desc">
            {{ tx("panel.psn.hiddenTrophy") }}
          </p>
        </aside>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Kompakt banner: oyunun geniş görseli, alt kenarı sayfaya karışır (Xbox / Epic oyun sayfasıyla aynı) */
.psn-game__head--art {
  position: relative;
  overflow: hidden;
  min-height: 12.5rem;
  padding: 1.6rem 1.4rem 2.6rem;
  border-radius: 1.2rem 1.2rem 0 0;
}
.psn-game__head--art > :not(.pha) {
  position: relative;
  z-index: 1;
}
/* Sağ altta yuvarlak başarım göstergesi */
.psn-game__head--art > .psn-gauge {
  position: absolute;
  right: 1.4rem;
  top: 1.4rem;
  z-index: 2;
}
.psn-game__head--art:has(> .psn-gauge) {
  padding-right: 7.5rem;
}
@media (max-width: 640px) {
  .psn-game__head--art > .psn-gauge {
    top: 0.8rem;
    right: 0.8rem;
    bottom: auto;
  }
  .psn-game__head--art:has(> .psn-gauge) {
    padding-right: 5.4rem;
  }
}
.psn-game__name {
  margin: 0;
  font-family: "Montserrat", "Segoe UI", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(1.3rem, 2.6vw, 1.75rem);
  font-weight: 700;
  line-height: 1.2;
  color: #f8fafc;
  text-shadow: 0 2px 14px rgb(0 0 0 / 0.6);
  overflow-wrap: anywhere;
}
@media (max-width: 640px) {
  .psn-game__head--art {
    padding: 1rem 0.9rem 2.2rem;
  }
}
.psn-game {
  width: 100%;
  max-width: max(1280px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding-bottom: 2rem;
}

.psn-game__back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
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
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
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
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}

.psn-game__ach-row strong {
  color: color-mix(in oklab, #7ec8ff var(--ck), #07669b);
  font-weight: 900;
}

.psn-game__ach-bar {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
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
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgba(8, 12, 22, 0.55) var(--dk), rgb(255 255 255 / 0.55));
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
  color: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
  border-color: rgba(232, 232, 232, 0.28);
}
.psn-tchip--g {
  color: color-mix(in oklab, #ffd700 var(--ck), #725f02);
  border-color: rgba(255, 215, 0, 0.3);
  background: rgba(255, 215, 0, 0.08);
}
.psn-tchip--s {
  color: color-mix(in oklab, #c0c0c0 var(--tk), #0b1220);
  border-color: rgba(192, 192, 192, 0.28);
}
.psn-tchip--b {
  color: color-mix(in oklab, #cd7f32 var(--ck), #8c4f05);
  border-color: rgba(205, 127, 50, 0.32);
  background: rgba(205, 127, 50, 0.08);
}

.psn-tchip.on {
  box-shadow: 0 0 0 2px color-mix(in srgb, rgba(105, 240, 174, 0.35) var(--gk), rgb(37 99 235 / 0.35));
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
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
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
  background: color-mix(in srgb, rgba(8, 12, 22, 0.65) var(--dk), rgb(255 255 255 / 0.65));
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
}

.psn-game__search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
}

.psn-game__search input::placeholder {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}

.psn-game__filters button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  border-radius: 999px;
  padding: 0.4rem 0.85rem;
  background: color-mix(in srgb, rgba(15, 23, 42, 0.45) var(--dk), rgb(255 255 255 / 0.45));
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  gap: 0.85rem;
}

/* Büyük ekranda col-6 (2 sütun) — PS kupa kartı gibi */
@media (min-width: 960px) {
  .psn-trophy-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.psn-trophy {
  --medal: #cd7f32;
  --medal-soft: rgba(205, 127, 50, 0.22);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  min-height: 100%;
  overflow: hidden;
  border-radius: 1rem;
  border: 1px solid rgba(148, 163, 184, 0.16);
  background:
    linear-gradient(
      105deg,
      color-mix(in srgb, rgba(16, 24, 36, 0.98) var(--dk), rgb(255 255 255 / 0.98)) 0%,
      color-mix(in srgb, rgba(12, 18, 28, 0.95) var(--dk), rgb(255 255 255 / 0.95)) 55%,
      color-mix(in srgb, var(--medal) 10%, color-mix(in srgb, #0b1018 var(--dk), #fff)) 100%
    );
  opacity: 0.78;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    opacity 0.15s ease;
}

.psn-trophy--bronze {
  --medal: #cd7f32;
  --medal-soft: rgba(205, 127, 50, 0.28);
}
.psn-trophy--silver {
  --medal: #c0c0c0;
  --medal-soft: rgba(192, 192, 192, 0.26);
}
.psn-trophy--gold {
  --medal: #ffd700;
  --medal-soft: rgba(255, 215, 0, 0.28);
}
.psn-trophy--platinum {
  --medal: color-mix(in oklab, #e8e8e8 var(--tn), #0f172a);
  --medal-soft: rgb(var(--ink) / 0.24);
}

.psn-trophy--earned {
  opacity: 1;
  border-color: color-mix(in srgb, var(--medal) 35%, rgba(148, 163, 184, 0.2));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--medal) 18%, transparent);
}

.psn-trophy:hover {
  opacity: 1;
  border-color: color-mix(in srgb, var(--medal) 45%, transparent);
}

@media (min-width: 560px) {
  .psn-trophy {
    grid-template-columns: minmax(0, 1.15fr) minmax(7.5rem, 0.85fr);
  }
}

.psn-trophy__main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.85rem;
  align-items: start;
  padding: 0.95rem 1rem;
  min-width: 0;
}

.psn-trophy__icon {
  position: relative;
  flex-shrink: 0;
}

.psn-trophy__icon img,
.psn-trophy__ph {
  width: 64px;
  height: 64px;
  border-radius: 0.75rem;
  object-fit: contain;
  background: #000;
  display: block;
  box-shadow: 0 0 0 1px rgb(var(--ink) / 0.08);
}

.psn-trophy__ph {
  background: rgba(0, 112, 209, 0.18);
}

.psn-trophy__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.1rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(8, 12, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(126, 200, 255, 0.35);
  color: color-mix(in oklab, #9fd4ff var(--ck), #236694);
  font-size: 0.62rem;
  font-weight: 850;
  letter-spacing: -0.02em;
  white-space: nowrap;
}

.psn-trophy__body {
  min-width: 0;
}

.psn-trophy__title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.45rem;
}

.psn-trophy__body strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 850;
  line-height: 1.25;
  letter-spacing: -0.02em;
  color: color-mix(in oklab, #f1f5f9 var(--tn), #0f172a);
}

.psn-trophy__meta {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  margin-top: 0.45rem;
}

.psn-trophy__medal {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  font-size: 0.78rem;
  font-weight: 850;
}

.psn-trophy__rarity {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.3;
}

.psn-trophy__when {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.4rem;
  color: color-mix(in oklab, #69f0ae var(--gk), var(--gt));
  font-size: 0.72rem;
  font-weight: 750;
  line-height: 1.2;
}

.psn-trophy__yt {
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

.psn-trophy__yt:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}

/* Sağ panel: madalya + açıklama (PS tarzı) */
.psn-trophy__side {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.9rem 1rem;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
  background:
    repeating-linear-gradient(
      -32deg,
      transparent,
      transparent 7px,
      color-mix(in srgb, var(--medal) 9%, transparent) 7px,
      color-mix(in srgb, var(--medal) 9%, transparent) 14px
    ),
    linear-gradient(
      180deg,
      color-mix(in srgb, var(--medal) 14%, color-mix(in srgb, #0c121a var(--dk), #fff)) 0%,
      color-mix(in srgb, rgba(8, 12, 18, 0.55) var(--dk), rgb(255 255 255 / 0.55)) 100%
    );
  min-width: 0;
}

@media (min-width: 560px) {
  .psn-trophy__side {
    border-top: 0;
    border-left: 1px solid rgba(148, 163, 184, 0.14);
  }
}

.psn-trophy__side-medal {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  color: color-mix(in oklab, var(--medal) var(--tk), #0b1220);
  font-weight: 900;
  letter-spacing: -0.02em;
}

.psn-trophy__side-medal em {
  font-style: normal;
  font-size: 0.92rem;
}

.psn-trophy__side-desc {
  margin: 0;
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a);
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
</style>
