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
const { tx } = useAppLocale();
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

const visible = computed(() => {
  if (filter.value === "earned") return trophies.value.filter((t) => t.earned);
  if (filter.value === "missing") return trophies.value.filter((t) => !t.earned);
  return trophies.value;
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
          %{{ progressPct }}
        </span>
      </div>
      <div class="psn-game__tstats" aria-label="Kupa sayıları">
        <span class="psn-tchip psn-tchip--pt">
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.platinum }}</strong>
          <em>{{ tx("panel.psn.trophyPlatinum") }}</em>
        </span>
        <span class="psn-tchip psn-tchip--g">
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.gold }}</strong>
          <em>{{ tx("panel.psn.trophyGold") }}</em>
        </span>
        <span class="psn-tchip psn-tchip--s">
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.silver }}</strong>
          <em>{{ tx("panel.psn.trophySilver") }}</em>
        </span>
        <span class="psn-tchip psn-tchip--b">
          <v-icon icon="mdi-trophy" size="15" />
          <strong>{{ earnedCounts.bronze }}</strong>
          <em>{{ tx("panel.psn.trophyBronze") }}</em>
        </span>
      </div>
    </header>

    <p v-if="errorMsg" class="psn-game__err">{{ errorMsg }}</p>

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
  max-width: 820px;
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
  font-size: 0.74rem;
  font-weight: 750;
}

.psn-tchip strong {
  font-weight: 900;
  letter-spacing: -0.02em;
}

.psn-tchip em {
  font-style: normal;
  opacity: 0.88;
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

.psn-game__err {
  color: #f87171;
  font-weight: 650;
}

.psn-game__filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.9rem 0;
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
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.psn-trophy {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.65rem 0.7rem;
  border-radius: 0.8rem;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.02);
  opacity: 0.55;
}

.psn-trophy--earned {
  opacity: 1;
  border-color: rgba(105, 240, 174, 0.22);
  background: rgba(105, 240, 174, 0.05);
}

.psn-trophy img,
.psn-trophy__ph {
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 0.45rem;
  object-fit: cover;
  flex-shrink: 0;
}

.psn-trophy__ph {
  background: rgba(0, 112, 209, 0.15);
}

.psn-trophy__body {
  flex: 1;
  min-width: 0;
}

.psn-trophy__body strong {
  display: block;
  font-size: 0.88rem;
}

.psn-trophy__body p {
  margin: 0.15rem 0 0;
  color: #94a3b8;
  font-size: 0.75rem;
  line-height: 1.35;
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
