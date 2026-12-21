<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import PanelChart from "~/components/panel/PanelChart.vue";
import store from "~/store/store";
import { useRoleCaps } from "~/composables/admin/useRoleCaps";
import { useAppLocale } from "~/composables/ui/useAppLocale";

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
      guests24h?: { last: number; prev: number } | null;
    };

const { tx, locale } = useAppLocale();
const _store = store();
const router = useRouter();
const { $auth } = useNuxtApp() as any;

useSeoMeta({
  title: () => `${tx("panel.traffic.title")} | npmrungame`,
  robots: "noindex, nofollow",
});

const numLocale = computed(() => (locale.value === "en" ? "en-US" : "tr-TR"));
/** Son 24 saat vs önceki 24 saat (misafir) */
const guestTrend = computed(() => {
  const d = data.value;
  if (!d || !d.configured || !d.guests24h) return null;
  const { last, prev } = d.guests24h;
  if (!prev && !last) return null;
  if (!prev) return { dir: "up" as const, text: tx("panel.traffic.guests24hNew") };
  const pct = Math.round(((last - prev) / prev) * 100);
  const dir = pct > 0 ? ("up" as const) : pct < 0 ? ("down" as const) : ("flat" as const);
  return { dir, text: `${pct > 0 ? "+" : ""}${pct}%` };
});

const loading = ref(true);
const error = ref("");
const data = ref<Overview | null>(null);

/** Owner ya da rol yönetiminde "Site trafiği" açık rol */
const roleCaps = useRoleCaps();
const isOwner = computed(() => roleCaps.can("page.traffic"));

async function load(fresh = false) {
  await roleCaps.load();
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
      toneLight: "#047857",
    },
    {
      key: "d7",
      label: tx("panel.traffic.last7"),
      t: d.totals.d7,
      icon: "mdi-calendar-week",
      tone: "#60a5fa",
      toneLight: "#1d4ed8",
    },
    {
      key: "d30",
      label: tx("panel.traffic.last30"),
      t: d.totals.d30,
      icon: "mdi-calendar-month",
      tone: "#fbbf24",
      toneLight: "#b45309",
    },
  ];
});

/** Son 30 gün çizgi grafiği */
const dailyLabels = computed(() => {
  // GA tarihi: YYYYMMDD → "13 Aralık 2026" / "Dec 13, 2026"
  const f = new Intl.DateTimeFormat(locale.value === "en" ? "en-US" : "tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  return (ready.value?.daily || []).map((x) => {
    const y = Number(x.date.slice(0, 4));
    const m = Number(x.date.slice(4, 6));
    const d = Number(x.date.slice(6, 8));
    return y && m && d ? f.format(new Date(y, m - 1, d)) : x.date;
  });
});
const dailySeries = computed(() => {
  const d = ready.value?.daily || [];
  return [
    { label: tx("panel.traffic.views"), data: d.map((x) => x.views) },
    {
      label: tx("panel.traffic.visitors"),
      data: d.map((x) => x.users),
      color: "#60a5fa",
      dash: [6, 4],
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
    color: "#f59e0b",
  },
]);

/** GA "(not set)" / "(unknown)" / boş → tek "Etiketlenmemiş" dilimi (eski ziyaretler) */
const typeRows = computed(() => {
  const known = new Map<string, number>();
  let unknown = 0;
  for (const u of ready.value?.userTypes || []) {
    if (u.type === "guest" || u.type === "member" || u.type === "owner") {
      known.set(u.type, (known.get(u.type) || 0) + u.users);
    } else {
      unknown += u.users;
    }
  }
  const rows = [...known.entries()].map(([type, users]) => ({ type, users }));
  if (unknown > 0) rows.push({ type: "unknown", users: unknown });
  return rows.sort((a, b) => b.users - a.users);
});
const TYPE_COLORS: Record<string, string> = {
  guest: "#60a5fa",
  member: "#34d399",
  owner: "#fbbf24",
  unknown: "#94a3b8",
};
const typeLabels = computed(() => typeRows.value.map((r) => typeLabel(r.type)));
const typeColors = computed(() =>
  typeRows.value.map((r) => TYPE_COLORS[r.type] || "#94a3b8")
);
const typeSeries = computed(() => [
  {
    label: tx("panel.traffic.visitors"),
    data: typeRows.value.map((r) => r.users),
  },
]);

const hasDaily = computed(() =>
  (ready.value?.daily || []).some((x) => x.views > 0 || x.users > 0)
);

function typeLabel(t: string) {
  if (t === "guest") return tx("panel.traffic.typeGuest");
  if (t === "member") return tx("panel.traffic.typeMember");
  if (t === "owner") return tx("panel.traffic.typeOwner");
  return tx("panel.traffic.typeUnknown");
}

const stamp = computed(() => {
  const d = ready.value;
  if (!d) return "";
  return new Intl.DateTimeFormat(locale.value === "en" ? "en-GB" : "tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(d.updatedAt));
});
</script>

<template>
  <div class="tr">
    <header class="tr__head">
      <div class="tr__head-main">
        <PanelPageTitle :text="tx('panel.traffic.title')" />
        <p v-if="stamp" class="tr__updated tr__tip" tabindex="0">
          <v-icon icon="mdi-clock-outline" size="16" start />
          {{ tx("panel.traffic.lastUpdate") }} {{ stamp }}
          <v-tooltip
            activator="parent"
            location="bottom"
            max-width="270"
            content-class="tr-tip"
            :text="tx('panel.traffic.delayHint')"
          />
        </p>
      </div>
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

    <!-- Skeleton: gerçek yerleşimle aynı (3 kart + grafik + 3 panel) -->
    <template v-if="loading && !data">
      <div
        class="tr-sk"
        aria-busy="true"
        :aria-label="tx('panel.traffic.loading')"
      >
        <section class="tr__cards">
          <article v-for="n in 3" :key="`sk-c-${n}`" class="tr__card">
            <span class="tr-sk__shine" />
            <div class="tr__card-top">
              <i class="tr-sk__b tr-sk__b--title" />
              <i class="tr-sk__b tr-sk__b--chip" />
            </div>
            <i class="tr-sk__b tr-sk__b--big" />
            <i class="tr-sk__b tr-sk__b--label" />
            <div class="tr-sk__mini">
              <i class="tr-sk__b tr-sk__b--stat" />
              <i class="tr-sk__b tr-sk__b--stat" />
              <i class="tr-sk__b tr-sk__b--stat" />
            </div>
          </article>
        </section>

        <section class="tr__panel">
          <span class="tr-sk__shine" />
          <i class="tr-sk__b tr-sk__b--title" />
          <div class="tr-sk__chart">
            <i
              v-for="(h, i) in [38, 52, 44, 70, 58, 82, 64, 90, 72, 60, 78, 66]"
              :key="`sk-bar-${i}`"
              class="tr-sk__col"
              :style="{ height: `${h}%` }"
            />
          </div>
        </section>

        <div class="tr__grid">
          <section v-for="n in 3" :key="`sk-p-${n}`" class="tr__panel">
            <span class="tr-sk__shine" />
            <i class="tr-sk__b tr-sk__b--title" />
            <div class="tr-sk__rows">
              <i
                v-for="(w, i) in [92, 74, 58, 44, 30]"
                :key="`sk-r-${n}-${i}`"
                class="tr-sk__row"
                :style="{ width: `${w}%` }"
              />
            </div>
          </section>
        </div>
      </div>
    </template>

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
          :style="{ '--tone-dark': c.tone, '--tone-light': c.toneLight }"
        >
          <div class="tr__card-top">
            <h2 class="tr__card-title">{{ c.label }}</h2>
            <span class="tr__chip" aria-hidden="true">
              <v-icon :icon="c.icon" size="20" />
            </span>
          </div>
          <div class="tr__big">
            <v-icon icon="mdi-eye-outline" size="26" class="tr__big-ico" />
            <PanelCountNumber :value="c.t.views" :compact="false" :duration="1100" />
          </div>
          <div class="tr__big-label tr__tip" tabindex="0">
            {{ tx("panel.traffic.views") }}
            <v-tooltip
              activator="parent"
              location="top"
              max-width="270" content-class="tr-tip"
              :text="tx('panel.traffic.tip.views')"
            />
          </div>
          <dl class="tr__mini">
            <div class="tr__stat tr__tip" tabindex="0">
              <v-icon icon="mdi-account-group-outline" size="18" />
              <div>
                <dt>{{ tx("panel.traffic.visitors") }}</dt>
                <dd><PanelCountNumber :value="c.t.users" :compact="false" :duration="1100" /></dd>
              </div>
              <v-tooltip
                activator="parent"
                location="top"
                max-width="270" content-class="tr-tip"
                :text="tx('panel.traffic.tip.visitors')"
              />
            </div>
            <div class="tr__stat tr__tip" tabindex="0">
              <v-icon icon="mdi-cursor-default-click-outline" size="18" />
              <div>
                <dt>{{ tx("panel.traffic.sessions") }}</dt>
                <dd><PanelCountNumber :value="c.t.sessions" :compact="false" :duration="1100" /></dd>
              </div>
              <v-tooltip
                activator="parent"
                location="top"
                max-width="270" content-class="tr-tip"
                :text="tx('panel.traffic.tip.sessions')"
              />
            </div>
            <div class="tr__stat tr__tip" tabindex="0">
              <v-icon icon="mdi-account-plus-outline" size="18" />
              <div>
                <dt>{{ tx("panel.traffic.newVisitors") }}</dt>
                <dd><PanelCountNumber :value="c.t.newUsers" :compact="false" :duration="1100" /></dd>
              </div>
              <v-tooltip
                activator="parent"
                location="top"
                max-width="270" content-class="tr-tip"
                :text="tx('panel.traffic.tip.newVisitors')"
              />
            </div>
          </dl>
        </article>
      </section>

      <section class="tr__panel">
        <h2 class="tr__h">
          <v-icon icon="mdi-chart-line" size="18" />
          {{ tx("panel.traffic.daily") }}
        </h2>
        <div v-if="hasDaily" class="tr__chart-pull">
          <PanelChart
            type="line"
            legend-align="end"
            :labels="dailyLabels"
            :series="dailySeries"
            :height="260"
          />
        </div>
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
            :labels="pageLabels"
            :full-labels="pageLabels"
            :series="pageSeries"
            :height="300"
            :max-label="18"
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
            :labels="clickLabels"
            :full-labels="clickLabels"
            :series="clickSeries"
            :height="300"
            :max-label="18"
          />
          <p v-else class="tr__empty">{{ tx("panel.traffic.emptyClicks") }}</p>
        </section>

        <section class="tr__panel tr__panel--center">
          <h2 class="tr__h">
            <v-icon icon="mdi-account-multiple-outline" size="18" />
            {{ tx("panel.traffic.userTypes") }}
          </h2>
          <PanelChart
            v-if="ready.userTypes && ready.userTypes.some((u) => u.users > 0)"
            type="doughnut"
            :labels="typeLabels"
            :series="typeSeries"
            :colors="typeColors"
            :height="300"
          />
          <p v-else-if="ready.userTypes === null" class="tr__empty">
            {{ tx("panel.traffic.userTypesHint") }}
          </p>
          <p v-else class="tr__empty">{{ tx("panel.traffic.empty") }}</p>
        </section>
      </div>

      <section
        v-if="ready.guests24h"
        class="tr-guests"
        role="status"
      >
        <span class="tr-guests__ico" aria-hidden="true">
          <v-icon icon="mdi-account-plus-outline" size="24" />
        </span>
        <div class="tr-guests__text">
          <span class="tr-guests__label">{{ tx("panel.traffic.guests24hTitle") }}</span>
          <strong>
            <span class="tr-guests__n">{{ ready.guests24h.last.toLocaleString(numLocale) }}</span>
            {{ tx("panel.traffic.guests24hUnit") }}
          </strong>
          <span class="tr-guests__hint">{{ tx("panel.traffic.guests24hHint") }}</span>
        </div>
        <span
          v-if="guestTrend"
          class="tr-guests__trend"
          :data-dir="guestTrend.dir"
          :title="tx('panel.traffic.guests24hPrev').replace('{n}', ready.guests24h.prev.toLocaleString(numLocale))"
        >
          <v-icon
            :icon="guestTrend.dir === 'up' ? 'mdi-trending-up' : guestTrend.dir === 'down' ? 'mdi-trending-down' : 'mdi-trending-neutral'"
            size="18"
          />
          {{ guestTrend.text }}
        </span>
      </section>
    </template>
  </div>
</template>

<style scoped>
.tr {
  display: grid;
  gap: 1.1rem;
  min-width: 0;
  width: 100%;
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.5rem 0.25rem 2rem;
}
/* Alt bilgi kutusu: son 24 saatte gelen yeni misafirler */
.tr-guests {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1rem 1.25rem;
  border-radius: 16px;
  border: 1px solid rgb(96 165 250 / 0.3);
  background:
    radial-gradient(80% 160% at 0% 50%, rgb(96 165 250 / 0.14), transparent 65%),
    var(--panel-card, #0c1220);
}
.tr-guests__ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 2.8rem;
  height: 2.8rem;
  border-radius: 12px;
  color: color-mix(in oklab, #60a5fa var(--ck), #005fb8);
  background: rgb(96 165 250 / 0.14);
}
.tr-guests__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}
.tr-guests__label {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--panel-muted, #94a3b8);
}
.tr-guests__text strong {
  font-size: 1rem;
  color: var(--panel-text, #e8eef7);
}
.tr-guests__n {
  font-family: "Montserrat", ui-sans-serif, system-ui, sans-serif;
  font-size: 1.6rem;
  font-weight: 900;
  color: color-mix(in oklab, #60a5fa var(--ck), #005fb8);
  font-variant-numeric: tabular-nums;
}
.tr-guests__hint {
  font-size: 0.78rem;
  color: var(--panel-muted, #94a3b8);
}
.tr-guests__trend {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 800;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  background: rgb(148 163 184 / 0.12);
}
.tr-guests__trend[data-dir="up"] {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
  background: rgb(52 211 153 / 0.12);
}
.tr-guests__trend[data-dir="down"] {
  color: color-mix(in oklab, #f87171 var(--ck), #ac2530);
  background: rgb(248 113 113 / 0.12);
}
@media (max-width: 600px) {
  .tr-guests {
    flex-wrap: wrap;
  }
}
.tr__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}
/* Legend başlık satırının sağına çıkar */
.tr__chart-pull {
  margin-top: -2.1rem;
  pointer-events: none;
}
.tr__chart-pull :deep(canvas) {
  pointer-events: auto;
}
.tr__head-main {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}
.tr__updated {
  margin: 0;
  display: flex;
  align-items: center;
  width: fit-content;
  font-size: 0.82rem;
  color: var(--panel-muted, #94a3b8);
  font-variant-numeric: tabular-nums;
}
.tr__refresh {
  display: inline-grid;
  place-items: center;
  width: 2.5rem;
  height: 2.5rem;
  border-radius: 0.75rem;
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
/* Halka grafik: kartın kalan alanında dikey + yatay ortalı */
.tr__panel--center {
  display: flex;
  flex-direction: column;
}
.tr__panel--center > .pc,
.tr__panel--center > .tr__empty {
  margin-block: auto;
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
  --tone: var(--tone-dark, var(--panel-accent, #059669));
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
/* Aydınlık modda parlak yeşil/sarı okunmuyor → koyu tonlar */
:global(.panel-shell[data-theme="light"] .tr__card) {
  --tone: var(--tone-light, var(--panel-accent, #2563eb));
}
:global(.panel-shell[data-theme="light"] .tr__card .tr__chip) {
  background: color-mix(in srgb, var(--tone) 14%, transparent);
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
  text-decoration: underline dotted;
  text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
  text-underline-offset: 3px;
}
.tr__tip {
  cursor: help;
  outline: none;
}
.tr__tip:focus-visible {
  border-radius: 0.5rem;
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--panel-accent, #69f0ae) 55%, transparent);
}
.tr__big-label.tr__tip {
  width: fit-content;
  text-decoration: underline dotted;
  text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
  text-underline-offset: 3px;
}

.tr__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.85rem;
}

/* Tooltip (body'ye teleport edilir → :global) */
:global(.v-tooltip > .tr-tip.v-overlay__content) {
  padding: 0.6rem 0.8rem;
  border-radius: 0.7rem;
  border: 1px solid rgba(148, 163, 184, 0.28);
  background: color-mix(in srgb, rgba(10, 16, 28, 0.97) var(--dk), rgb(255 255 255 / 0.97)) !important;
  color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a) !important;
  font-size: 0.78rem;
  font-weight: 600;
  line-height: 1.45;
  box-shadow: 0 10px 28px rgb(0 0 0 / calc(0.4 * var(--sh)));
}

/* Skeleton */
.tr-sk {
  display: grid;
  gap: 1.1rem;
  min-width: 0;
}
.tr-sk .tr__card,
.tr-sk .tr__panel {
  position: relative;
  overflow: hidden;
}
.tr-sk .tr__card:hover {
  transform: none;
}
.tr-sk__shine {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(
    110deg,
    transparent 20%,
    color-mix(in srgb, var(--panel-accent, #69f0ae) 12%, transparent) 48%,
    transparent 72%
  );
  background-size: 220% 100%;
  animation: tr-sk-shine 1.35s ease-in-out infinite;
}
.tr-sk__b,
.tr-sk__col,
.tr-sk__row {
  display: block;
  border-radius: 0.55rem;
  background: color-mix(in srgb, var(--panel-soft, #1a2333) 80%, #334155);
}
.tr-sk__b--title {
  width: 7.5rem;
  height: 0.8rem;
  margin-bottom: 0.7rem;
}
.tr__card-top .tr-sk__b--title {
  margin-bottom: 0;
}
.tr-sk__b--chip {
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 0.75rem;
}
.tr-sk__b--big {
  width: 55%;
  height: 2.4rem;
  margin: 0.4rem 0 0.5rem;
  border-radius: 0.7rem;
}
.tr-sk__b--label {
  width: 40%;
  height: 0.7rem;
}
.tr-sk__mini {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
  margin-top: 1rem;
}
.tr-sk__b--stat {
  height: 2.6rem;
  border-radius: 0.7rem;
}
.tr-sk__chart {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
  height: 220px;
  padding-top: 0.4rem;
}
.tr-sk__col {
  flex: 1;
  min-width: 0;
  border-radius: 0.4rem 0.4rem 0.15rem 0.15rem;
}
.tr-sk__rows {
  display: grid;
  gap: 0.7rem;
  padding-top: 0.2rem;
  min-height: 9rem;
}
.tr-sk__row {
  height: 1rem;
  border-radius: 0.4rem;
}
@keyframes tr-sk-shine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -120% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .tr-sk__shine {
    animation: none;
  }
}

@media (max-width: 960px) {
  .tr__grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 700px) {
  .tr-sk__mini {
    grid-template-columns: 1fr;
  }
  .tr__cards {
    grid-template-columns: 1fr;
  }
}
</style>
