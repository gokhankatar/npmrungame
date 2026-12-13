<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelChart from "~/components/panel/PanelChart.vue";
import store from "~/store/store";
import { isChannelOwner } from "~/utils/channelOwnerGames";
import { useAppLocale } from "~/composables/useAppLocale";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

type Totals = { views: number; users: number; sessions: number; newUsers: number };
type Overview =
  | { configured: false }
  | {
      configured: true;
      updatedAt: number;
      totals: { today: Totals; d7: Totals; d30: Totals };
      daily: Array<{ date: string; views: number; users: number }>;
      pages: Array<{ path: string; views: number; users: number }>;
      clicks: Array<{ name: string; count: number }>;
      userTypes: Array<{ type: string; users: number; views: number }> | null;
    };

const { tx, locale } = useAppLocale();
const _store = store();
const router = useRouter();
const { $auth } = useNuxtApp() as any;

useSeoMeta({
  title: () => `${tx("panel.traffic.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const loading = ref(true);
const error = ref("");
const data = ref<Overview | null>(null);

const isOwner = computed(() => isChannelOwner(_store.user?.uid));

const nf = computed(
  () => new Intl.NumberFormat(locale.value === "en" ? "en-US" : "tr-TR")
);
const fmt = (n: number) => nf.value.format(Math.round(n || 0));

async function load(fresh = false) {
  if (!isOwner.value) {
    await router.replace("/dashboard");
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    const token = await $auth?.currentUser?.getIdToken?.();
    data.value = await $fetch<Overview>("/api/admin/analytics", {
      headers: { authorization: `Bearer ${token || ""}` },
      query: fresh ? { fresh: 1 } : undefined,
    });
  } catch (e: any) {
    error.value =
      e?.data?.statusMessage || e?.statusMessage || e?.message || "error";
    data.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());

const ready = computed(() =>
  data.value && data.value.configured ? data.value : null
);

const cards = computed(() => {
  const d = ready.value;
  if (!d) return [];
  return [
    {
      key: "today",
      label: tx("panel.traffic.today"),
      t: d.totals.today,
      icon: "mdi-calendar-today",
      tone: "#69f0ae",
    },
    {
      key: "d7",
      label: tx("panel.traffic.last7"),
      t: d.totals.d7,
      icon: "mdi-calendar-week",
      tone: "#60a5fa",
    },
    {
      key: "d30",
      label: tx("panel.traffic.last30"),
      t: d.totals.d30,
      icon: "mdi-calendar-month",
      tone: "#fbbf24",
    },
  ];
});

/** Son 30 gün çizgi grafiği */
const dailyLabels = computed(() =>
  (ready.value?.daily || []).map(
    (x) => `${x.date.slice(6, 8)}.${x.date.slice(4, 6)}`
  )
);
const dailySeries = computed(() => {
  const d = ready.value?.daily || [];
  return [
    { label: tx("panel.traffic.views"), data: d.map((x) => x.views) },
    {
      label: tx("panel.traffic.visitors"),
      data: d.map((x) => x.users),
      color: "#60a5fa",
    },
  ];
});

const pageLabels = computed(() => (ready.value?.pages || []).map((p) => p.path));
const pageSeries = computed(() => [
  {
    label: tx("panel.traffic.views"),
    data: (ready.value?.pages || []).map((p) => p.views),
  },
]);

const clickLabels = computed(() => (ready.value?.clicks || []).map((c) => c.name));
const clickSeries = computed(() => [
  {
    label: tx("panel.traffic.clicks"),
    data: (ready.value?.clicks || []).map((c) => c.count),
    color: "#fbbf24",
  },
]);

const typeLabels = computed(() =>
  (ready.value?.userTypes || []).map((u) => typeLabel(u.type))
);
const typeSeries = computed(() => [
  {
    label: tx("panel.traffic.visitors"),
    data: (ready.value?.userTypes || []).map((u) => u.users),
  },
]);

const hasDaily = computed(() =>
  (ready.value?.daily || []).some((x) => x.views > 0 || x.users > 0)
);

function typeLabel(t: string) {
  if (t === "guest") return tx("panel.traffic.typeGuest");
  if (t === "member") return tx("panel.traffic.typeMember");
  if (t === "owner") return tx("panel.traffic.typeOwner");
  return t;
}

const stamp = computed(() => {
  const d = ready.value;
  if (!d) return "";
  return new Intl.DateTimeFormat(locale.value === "en" ? "en-GB" : "tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(d.updatedAt));
});
</script>

<template>
  <div class="tr">
    <header class="tr__head">
      <PanelPageTitle :text="tx('panel.traffic.title')" />
      <button
        type="button"
        class="tr__refresh"
        :disabled="loading"
        :title="tx('panel.traffic.refresh')"
        :aria-label="tx('panel.traffic.refresh')"
        @click="load(true)"
      >
        <v-icon
          icon="mdi-refresh"
          size="20"
          :class="{ 'tr__spin': loading }"
        />
      </button>
    </header>

    <p v-if="loading && !data" class="tr__state">
      {{ tx("panel.traffic.loading") }}
    </p>

    <div v-else-if="error" class="tr__box tr__box--err">
      <strong>{{ tx("panel.traffic.error") }}</strong>
      <span>{{ error }}</span>
    </div>

    <div v-else-if="data && !data.configured" class="tr__box">
      <strong>{{ tx("panel.traffic.notConfigured") }}</strong>
      <span>{{ tx("panel.traffic.notConfiguredHint") }}</span>
      <code>GA4_PROPERTY_ID · GA4_CLIENT_EMAIL · GA4_PRIVATE_KEY</code>
    </div>

    <template v-else-if="ready">
      <section class="tr__cards" aria-label="Özet">
        <article
          v-for="c in cards"
          :key="c.key"
          class="tr__card"
          :style="{ '--tone': c.tone }"
        >
          <div class="tr__card-top">
            <h2 class="tr__card-title">{{ c.label }}</h2>
            <span class="tr__chip" aria-hidden="true">
              <v-icon :icon="c.icon" size="20" />
            </span>
          </div>
          <div class="tr__big">
            <v-icon icon="mdi-eye-outline" size="26" class="tr__big-ico" />
            {{ fmt(c.t.views) }}
          </div>
          <div class="tr__big-label">{{ tx("panel.traffic.views") }}</div>
          <dl class="tr__mini">
            <div class="tr__stat">
              <v-icon icon="mdi-account-group-outline" size="18" />
              <div>
                <dt>{{ tx("panel.traffic.visitors") }}</dt>
                <dd>{{ fmt(c.t.users) }}</dd>
              </div>
            </div>
            <div class="tr__stat">
              <v-icon icon="mdi-cursor-default-click-outline" size="18" />
              <div>
                <dt>{{ tx("panel.traffic.sessions") }}</dt>
                <dd>{{ fmt(c.t.sessions) }}</dd>
              </div>
            </div>
            <div class="tr__stat">
              <v-icon icon="mdi-account-plus-outline" size="18" />
              <div>
                <dt>{{ tx("panel.traffic.newVisitors") }}</dt>
                <dd>{{ fmt(c.t.newUsers) }}</dd>
              </div>
            </div>
          </dl>
        </article>
      </section>

      <section class="tr__panel">
        <h2 class="tr__h">
          <v-icon icon="mdi-chart-line" size="18" />
          {{ tx("panel.traffic.daily") }}
        </h2>
        <PanelChart
          v-if="hasDaily"
          type="line"
          :labels="dailyLabels"
          :series="dailySeries"
          :height="260"
        />
        <p v-else class="tr__empty">{{ tx("panel.traffic.empty") }}</p>
      </section>

      <div class="tr__grid">
        <section class="tr__panel">
          <h2 class="tr__h">
            <v-icon icon="mdi-file-document-outline" size="18" />
            {{ tx("panel.traffic.topPages") }}
          </h2>
          <PanelChart
            v-if="ready.pages.length"
            type="bar"
            horizontal
            :labels="pageLabels"
            :full-labels="pageLabels"
            :series="pageSeries"
            :height="Math.max(160, ready.pages.length * 34 + 30)"
            :max-label="20"
          />
          <p v-else class="tr__empty">{{ tx("panel.traffic.empty") }}</p>
        </section>

        <section class="tr__panel">
          <h2 class="tr__h">
            <v-icon icon="mdi-gesture-tap-button" size="18" />
            {{ tx("panel.traffic.clicks") }}
          </h2>
          <PanelChart
            v-if="ready.clicks.length"
            type="bar"
            horizontal
            :labels="clickLabels"
            :series="clickSeries"
            :height="Math.max(160, ready.clicks.length * 34 + 30)"
            :max-label="20"
          />
          <p v-else class="tr__empty">{{ tx("panel.traffic.emptyClicks") }}</p>
        </section>

        <section class="tr__panel">
          <h2 class="tr__h">
            <v-icon icon="mdi-account-multiple-outline" size="18" />
            {{ tx("panel.traffic.userTypes") }}
          </h2>
          <PanelChart
            v-if="ready.userTypes && ready.userTypes.some((u) => u.users > 0)"
            type="doughnut"
            :labels="typeLabels"
            :series="typeSeries"
            :height="220"
          />
          <p v-else-if="ready.userTypes === null" class="tr__empty">
            {{ tx("panel.traffic.userTypesHint") }}
          </p>
          <p v-else class="tr__empty">{{ tx("panel.traffic.empty") }}</p>
        </section>
      </div>

      <p class="tr__foot">
        {{ tx("panel.traffic.updated") }} {{ stamp }} ·
        {{ tx("panel.traffic.delayHint") }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.tr {
  display: grid;
  gap: 1.1rem;
  min-width: 0;
}
.tr__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
.tr__refresh {
  display: inline-grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 999px;
  border: 1px solid var(--panel-border, rgba(255, 255, 255, 0.12));
  background: var(--panel-soft, rgba(8, 12, 20, 0.55));
  color: var(--panel-text, #e8eef7);
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.tr__refresh:hover:not(:disabled) {
  border-color: var(--panel-accent, #059669);
  color: var(--panel-accent, #059669);
}
.tr__refresh:disabled {
  opacity: 0.6;
  cursor: default;
}
.tr__spin {
  animation: tr-spin 0.9s linear infinite;
}
@keyframes tr-spin {
  to {
    transform: rotate(360deg);
  }
}

.tr__state,
.tr__empty,
.tr__foot {
  margin: 0;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.85rem;
}

.tr__box {
  display: grid;
  gap: 0.4rem;
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-border, rgba(255, 255, 255, 0.12));
  background: var(--panel-soft, rgba(8, 12, 20, 0.55));
  color: var(--panel-text, #e8eef7);
  font-size: 0.9rem;
}
.tr__box--err {
  border-color: color-mix(in srgb, #ef4444 55%, transparent);
}
.tr__box code {
  font-size: 0.78rem;
  color: var(--panel-muted, #94a3b8);
  word-break: break-all;
}

.tr__cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}
.tr__card,
.tr__panel {
  padding: 1rem 1.1rem;
  border-radius: 1rem;
  border: 1px solid var(--panel-border, rgba(255, 255, 255, 0.12));
  background: var(--panel-soft, rgba(8, 12, 20, 0.55));
  min-width: 0;
}
.tr__card-title,
.tr__h {
  margin: 0 0 0.5rem;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.tr__h .v-icon {
  color: var(--panel-accent, #059669);
}

.tr__card {
  --tone: var(--panel-accent, #059669);
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(
      circle at 100% 0%,
      color-mix(in srgb, var(--tone) 16%, transparent),
      transparent 55%
    ),
    var(--panel-soft, rgba(8, 12, 20, 0.55));
  transition: transform 0.18s ease, border-color 0.18s ease;
}
.tr__card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--tone) 55%, transparent);
}
.tr__card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.6rem;
}
.tr__card-top .tr__card-title {
  margin: 0;
}
.tr__chip {
  display: inline-grid;
  place-items: center;
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 0.75rem;
  color: var(--tone);
  background: color-mix(in srgb, var(--tone) 16%, transparent);
}
.tr__big {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: clamp(1.8rem, 4vw, 2.4rem);
  font-weight: 800;
  line-height: 1.1;
  color: var(--tone);
  font-variant-numeric: tabular-nums;
}
.tr__big-ico {
  opacity: 0.8;
}
.tr__big-label {
  font-size: 0.8rem;
  color: var(--panel-muted, #94a3b8);
  margin: 0.15rem 0 0.8rem;
}
.tr__mini {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  margin: 0;
  padding-top: 0.75rem;
  border-top: 1px solid var(--panel-border, rgba(255, 255, 255, 0.12));
}
.tr__stat > div {
  display: flex;
  flex-direction: column-reverse;
}
.tr__stat {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  color: var(--panel-muted, #94a3b8);
}
.tr__mini dd {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.1;
  color: var(--panel-text, #e8eef7);
  font-variant-numeric: tabular-nums;
}
.tr__mini dt {
  font-size: 0.7rem;
  color: var(--panel-muted, #94a3b8);
}

.tr__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

@media (max-width: 960px) {
  .tr__grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 700px) {
  .tr__cards {
    grid-template-columns: 1fr;
  }
}
</style>
