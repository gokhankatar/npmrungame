<script setup lang="ts">
import { sharedFetch } from "~/utils/sharedFetch";
import { getDocs } from "firebase/firestore";
import store from "~/store/store";
import { useAppLocale } from "~/composables/useAppLocale";
import { usePsnAuth } from "~/composables/usePsnAuth";
import { useSteamHub } from "~/composables/useSteamHub";
import { useUserProfile } from "~/composables/useUserProfile";
import { gamesCollection } from "~/utils/channelOwnerGames";
import { getGameTimestampMs } from "~/utils/gameYear";
import {
  DEFAULT_MONTHLY_GAME_GOAL,
  MAX_MONTHLY_GAME_GOAL,
  MIN_MONTHLY_GAME_GOAL,
  resolveMonthlyGameGoal,
} from "~/utils/monthlyGoal";
import {
  psnYearTouch,
  steamYearTouch,
  type PlatformYearSlice,
} from "~/utils/platformYearTouch";

const { $firestore } = useNuxtApp();
const _store = store();
const { tx } = useAppLocale();
const { yearlyGameGoal, patchProfile, saving } = useUserProfile();
const { steamLinked, loadOwnedGames } = useSteamHub();
const { linked: psnLinked, authBody, persistRefreshed } = usePsnAuth();

const monthDone = ref(0);
const yearDone = ref(0);
const loading = ref(true);
const hoursLoading = ref(true);
const goalOpen = ref(false);
const draftMonthly = ref(DEFAULT_MONTHLY_GAME_GOAL);

const emptySlice = (): PlatformYearSlice => ({
  hoursApprox: 0,
  gamesTouched: 0,
});
const steamYear = ref<PlatformYearSlice>(emptySlice());
const psnYear = ref<PlatformYearSlice>(emptySlice());

const platformHoursTotal = computed(
  () => steamYear.value.hoursApprox + psnYear.value.hoursApprox
);

const platformHoursLinked = computed(
  () => steamLinked.value || psnLinked.value
);

const monthlyGoal = computed(() =>
  resolveMonthlyGameGoal(_store.user?.monthlyGameGoal)
);

const monthPct = computed(() => {
  const g = monthlyGoal.value;
  if (!g) return 0;
  return Math.min(100, Math.round((monthDone.value / g) * 100));
});

function monthStartMs() {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

async function loadPlatformHours() {
  hoursLoading.value = true;
  steamYear.value = emptySlice();
  psnYear.value = emptySlice();
  const year = new Date().getFullYear();
  try {
    const tasks: Promise<void>[] = [];

    if (steamLinked.value) {
      tasks.push(
        (async () => {
          try {
            const data = await loadOwnedGames();
            steamYear.value = steamYearTouch(data?.games || [], year);
          } catch {
            steamYear.value = emptySlice();
          }
        })()
      );
    }

    if (psnLinked.value && authBody().accessToken) {
      tasks.push(
        (async () => {
          try {
            const res = await sharedFetch<{
              success: boolean;
              data?: {
                titles?: Array<{
                  playDuration?: string | null;
                  lastPlayedDateTime?: string | null;
                }>;
              };
              refreshedToken?: any;
            }>("/api/psn/played", {
              method: "POST",
              body: { ...authBody(), limit: 200 },
            });
            await persistRefreshed(res.refreshedToken);
            psnYear.value = psnYearTouch(res.data?.titles || [], year);
          } catch {
            psnYear.value = emptySlice();
          }
        })()
      );
    }

    await Promise.all(tasks);
  } finally {
    hoursLoading.value = false;
  }
}

async function load() {
  const uid = _store.user?.uid;
  if (!uid || !$firestore) {
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const [completed, yearList] = await Promise.all([
      getDocs(gamesCollection($firestore, uid, "completed_games")),
      getDocs(gamesCollection($firestore, uid, "target_2026_games")),
    ]);
    const start = monthStartMs();
    monthDone.value = completed.docs.filter((d) => {
      const ms = getGameTimestampMs(d.data());
      return ms != null && ms >= start;
    }).length;
    yearDone.value = yearList.size;
  } finally {
    loading.value = false;
  }
}

function openGoal() {
  draftMonthly.value = monthlyGoal.value;
  goalOpen.value = true;
}

async function saveMonthlyGoal() {
  try {
    await patchProfile({ monthlyGameGoal: Number(draftMonthly.value) });
    goalOpen.value = false;
  } catch (e) {
    console.error("monthly goal", e);
  }
}

watch(
  () => _store.user?.uid,
  (uid) => {
    if (uid) {
      load();
      loadPlatformHours();
    }
  },
  { immediate: true }
);

watch([steamLinked, psnLinked], () => {
  if (_store.user?.uid) loadPlatformHours();
});
</script>

<template>
  <section class="pgs">
    <div class="pgs__grid">
      <article class="pgs-card pgs-card--month">
        <header>
          <p>{{ tx("panel.goals.monthTitle") }}</p>
          <button type="button" @click="openGoal">
            <v-icon icon="mdi-pencil-outline" size="16" />
            {{ tx("panel.goals.edit") }}
          </button>
        </header>
        <strong v-if="!loading">
          {{ monthDone }}
          <span>/ {{ monthlyGoal }}</span>
        </strong>
        <strong v-else>…</strong>
        <p class="pgs-card__hint">{{ tx("panel.goals.monthHint") }}</p>
        <div class="pgs-card__bar" :style="{ '--pct': `${monthPct}%` }">
          <span />
        </div>
      </article>

      <article class="pgs-card pgs-card--hours">
        <header>
          <p>{{ tx("panel.goals.platformHoursTitle") }}</p>
          <v-icon icon="mdi-timer-outline" size="20" />
        </header>
        <strong v-if="hoursLoading">…</strong>
        <strong v-else-if="platformHoursLinked || platformHoursTotal > 0">
          {{ platformHoursTotal }}
          <span>{{ tx("panel.summary.platformYearHours") }}</span>
        </strong>
        <strong v-else>—</strong>
        <p class="pgs-card__hint">{{ tx("panel.goals.platformHoursHint") }}</p>
      </article>

      <article class="pgs-card pgs-card--year">
        <header>
          <p>{{ tx("panel.goals.yearTitle") }}</p>
          <NuxtLink to="/dashboard/target-2026">
            {{ tx("panel.goals.openYear") }}
          </NuxtLink>
        </header>
        <strong v-if="!loading">
          {{ yearDone }}
          <span>/ {{ yearlyGameGoal }}</span>
        </strong>
        <strong v-else>…</strong>
        <p class="pgs-card__hint">{{ tx("panel.goals.yearHint") }}</p>
      </article>
    </div>

    <v-dialog v-model="goalOpen" max-width="420">
      <v-card class="pa-4">
        <h3 class="mb-2">{{ tx("panel.goals.monthDialogTitle") }}</h3>
        <p class="text-medium-emphasis mb-4" style="font-size: 0.85rem">
          {{ tx("panel.goals.monthDialogLead") }}
        </p>
        <v-text-field
          v-model.number="draftMonthly"
          type="number"
          :min="MIN_MONTHLY_GAME_GOAL"
          :max="MAX_MONTHLY_GAME_GOAL"
          :label="tx('panel.goals.monthField')"
          variant="outlined"
          density="compact"
          hide-details
        />
        <div class="d-flex justify-end ga-2 mt-4">
          <v-btn variant="text" @click="goalOpen = false">
            {{ tx("panel.goals.cancel") }}
          </v-btn>
          <v-btn color="primary" :loading="saving" @click="saveMonthlyGoal">
            {{ tx("panel.goals.save") }}
          </v-btn>
        </div>
      </v-card>
    </v-dialog>
  </section>
</template>

<style scoped>
.pgs {
  margin: 0 0 1.25rem;
}

.pgs__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
}

@media (max-width: 900px) {
  .pgs__grid {
    grid-template-columns: 1fr;
  }
}

.pgs-card {
  padding: 0.9rem 1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-card-border, rgb(15 23 42 / 0.12));
  background: var(--panel-card, #0c1220);
}

.pgs-card header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.45rem;
}

.pgs-card header p {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.75rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.pgs-card header button,
.pgs-card header a {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  border: 0;
  background: transparent;
  color: #69f0ae;
  font: inherit;
  font-size: 0.75rem;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
}

.pgs-card strong {
  display: block;
  font-size: 1.55rem;
  font-weight: 900;
  line-height: 1.1;
}

.pgs-card strong span {
  color: var(--panel-muted, #94a3b8);
  font-size: 1rem;
  font-weight: 700;
}

.pgs-card__hint {
  margin: 0.35rem 0 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.78rem;
}

.pgs-card__bar {
  margin-top: 0.7rem;
  height: 0.35rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.pgs-card__bar span {
  display: block;
  height: 100%;
  width: var(--pct, 0%);
  border-radius: inherit;
  background: linear-gradient(90deg, #69f0ae, #66c0f4);
}

.pgs-card--hours strong {
  color: #66c0f4;
}
</style>
