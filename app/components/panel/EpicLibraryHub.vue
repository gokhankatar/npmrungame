<script setup lang="ts">
import { useAppLocale } from "~/composables/useAppLocale";
import type { StoredPlatformGame } from "~/composables/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panelNav";

/** Epic kütüphanesi: Xbox/PlayStation sayfalarıyla aynı düzen (özet + kapaklı ızgara). */
const props = defineProps<{ games: StoredPlatformGame[]; syncText?: string }>();
const { tx, locale } = useAppLocale();
const manageOpen = ref(false);

const search = ref("");
const sort = ref<"recent" | "name" | "progress">("recent");

const nf = computed(() => new Intl.NumberFormat(locale.value === "en" ? "en-US" : "tr-TR"));
const dateFmt = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(locale.value === "en" ? "en-US" : "tr-TR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};
const hoursLabel = (sec: number | null) => {
  if (sec == null || sec <= 0) return "";
  const h = sec / 3600;
  return h < 1
    ? `${Math.round(sec / 60)} ${tx("panel.epic.min")}`
    : `${nf.value.format(Math.round(h * 10) / 10)} ${tx("panel.epic.hour")}`;
};

type Row = {
  id: string;
  title: string;
  img: string | null;
  known: boolean;
  unlocked: number;
  total: number;
  pct: number;
  xp: number;
  lastUnlockMs: number;
  seconds: number | null;
  playnite: boolean;
  lastPlayed: string | null;
};

const rows = computed<Row[]>(() =>
  props.games.map((g) => {
    const a = g.achievements;
    const known = !!a && a.state === "known" && (a.total || 0) > 0;
    const items = a?.items || [];
    const unlockedItems = items.filter((i) => i.unlocked === true);
    const total = known ? a!.total || 0 : 0;
    const unlocked = known ? a!.unlocked || 0 : 0;
    return {
      id: g.id,
      title: g.title,
      img: g.imageUrl,
      known,
      unlocked,
      total,
      pct: total ? Math.round((unlocked / total) * 100) : 0,
      xp: unlockedItems.reduce((s, i) => s + (i.xp || 0), 0),
      lastUnlockMs: unlockedItems.reduce((m, i) => {
        const t = i.unlockedAt ? Date.parse(i.unlockedAt) : 0;
        return Number.isFinite(t) && t > m ? t : m;
      }, 0),
      seconds: g.playtimeSeconds,
      playnite: g.playtimeSource === "playnite_local",
      lastPlayed: g.lastPlayedDate,
    };
  })
);

const stats = computed(() => {
  const withAch = rows.value.filter((r) => r.known);
  const secs = rows.value.reduce((s, r) => s + (r.seconds && r.seconds > 0 ? r.seconds : 0), 0);
  const lastPlayed = rows.value.map((r) => r.lastPlayed || "").sort().pop() || "";
  return {
    games: rows.value.length,
    unlocked: withAch.reduce((s, r) => s + r.unlocked, 0),
    xp: withAch.reduce((s, r) => s + r.xp, 0),
    seconds: secs,
    lastPlayed,
  };
});

const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase("tr");
  let list = rows.value.filter((r) => !q || r.title.toLocaleLowerCase("tr").includes(q));
  list = [...list];
  if (sort.value === "name") {
    list.sort((a, b) => a.title.localeCompare(b.title, locale.value === "en" ? "en" : "tr"));
  } else if (sort.value === "progress") {
    list.sort((a, b) => Number(b.known) - Number(a.known) || b.pct - a.pct || a.title.localeCompare(b.title));
  } else {
    // son açılan başarım, sonra başarımı olanlar, sonra diğerleri
    list.sort(
      (a, b) =>
        b.lastUnlockMs - a.lastUnlockMs ||
        Number(b.known) - Number(a.known) ||
        a.title.localeCompare(b.title)
    );
  }
  return list;
});

const gameHref = (r: Row) => `/dashboard/platforms/epic/games/${encodeURIComponent(r.id)}`;
</script>

<template>
  <div class="ep-hub">
    <section class="ep-banner">
      <div class="ep-banner__top">
        <span class="ep-banner__logo"><v-icon :icon="EPIC_GAMES_ICON" size="26" /></span>
        <div class="ep-banner__id">
          <strong>Epic Games</strong>
          <span v-if="syncText" class="ep-banner__sync">
            <span class="ep-banner__ok"><v-icon icon="mdi-check-circle" size="13" /> {{ tx("panel.import.comp.connected") }}</span>
            {{ syncText }}
          </span>
        </div>
        <button
          v-if="$slots.manage"
          type="button"
          class="ep-banner__gear"
          :class="{ on: manageOpen }"
          :aria-expanded="manageOpen"
          :aria-label="tx('panel.import.data.title')"
          @click="manageOpen = !manageOpen"
        >
          <v-icon icon="mdi-cog-outline" size="20" />
        </button>
      </div>

      <div v-if="manageOpen && $slots.manage" class="ep-banner__manage">
        <slot name="manage" />
      </div>

      <ul class="ep-stats">
        <li>
          <strong>{{ stats.games }}</strong>
          <span>{{ tx("panel.epic.stat.games") }}</span>
        </li>
        <li>
          <strong>{{ nf.format(stats.unlocked) }}</strong>
          <span>{{ tx("panel.epic.stat.unlocked") }}</span>
        </li>
        <li>
          <strong>{{ nf.format(stats.xp) }}</strong>
          <span>XP</span>
        </li>
        <li v-if="stats.seconds > 0">
          <strong>{{ hoursLabel(stats.seconds) }}</strong>
          <span>{{ tx("panel.epic.stat.time") }}</span>
        </li>
        <li v-if="stats.lastPlayed">
          <strong>{{ dateFmt(stats.lastPlayed) }}</strong>
          <span>{{ tx("panel.epic.stat.lastPlayed") }}</span>
        </li>
      </ul>
    </section>

    <div class="ep-toolbar">
      <label class="ep-search">
        <v-icon icon="mdi-magnify" size="18" />
        <input v-model="search" type="search" :placeholder="tx('panel.epic.search')" />
      </label>
      <div class="ep-sort" role="group" :aria-label="tx('panel.epic.sort')">
        <button type="button" :class="{ on: sort === 'recent' }" @click="sort = 'recent'">
          {{ tx("panel.epic.sortRecent") }}
        </button>
        <button type="button" :class="{ on: sort === 'progress' }" @click="sort = 'progress'">
          {{ tx("panel.epic.sortProgress") }}
        </button>
        <button type="button" :class="{ on: sort === 'name' }" @click="sort = 'name'">
          {{ tx("panel.epic.sortName") }}
        </button>
      </div>
    </div>

    <p v-if="!filtered.length" class="ep-empty">{{ tx("panel.epic.empty") }}</p>
    <ul v-else class="ep-grid">
      <li v-for="r in filtered" :key="r.id">
        <NuxtLink :to="gameHref(r)" class="ep-card">
          <div class="ep-card__media">
            <img v-if="r.img" :src="r.img" :alt="r.title" loading="lazy" referrerpolicy="no-referrer" />
            <div v-else class="ep-card__ph" aria-hidden="true">
              <v-icon icon="mdi-controller" size="28" />
            </div>
          </div>
          <div class="ep-card__body">
            <strong class="ep-card__title">{{ r.title }}</strong>
            <div v-if="hoursLabel(r.seconds) || r.lastPlayed" class="ep-card__chips">
              <span v-if="hoursLabel(r.seconds)" class="ep-chip">
                <v-icon icon="mdi-clock-outline" size="13" />
                {{ hoursLabel(r.seconds) }}
                <em v-if="r.playnite">Playnite</em>
              </span>
              <span v-if="r.lastPlayed" class="ep-chip ep-chip--muted">
                <v-icon icon="mdi-calendar-clock" size="13" />
                {{ dateFmt(r.lastPlayed) }}
              </span>
            </div>
            <div v-if="r.known" class="ep-card__ach">
              <div class="ep-card__bar"><span :style="{ width: `${r.pct}%` }" /></div>
              <span>{{ r.unlocked }}/{{ r.total }} · %{{ r.pct }}</span>
            </div>
            <span v-else class="ep-card__noach">{{ tx("panel.epic.noAch") }}</span>
          </div>
        </NuxtLink>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ep-hub {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.ep-banner {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  padding: 0.95rem 1.1rem;
  border-radius: 1.1rem;
  border: 1px solid rgb(38 187 255 / 0.22);
  background:
    radial-gradient(120% 140% at 0% 0%, rgb(38 187 255 / 0.14), transparent 55%),
    rgb(10 14 22 / 0.78);
}
.ep-banner__top {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}
.ep-banner__logo {
  display: grid;
  place-items: center;
  width: 2.6rem;
  height: 2.6rem;
  flex: none;
  border-radius: 0.8rem;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: rgb(255 255 255 / 0.05);
  color: #e8eef7;
}
.ep-banner__id {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  flex: 1;
}
.ep-banner__id > strong {
  font-size: 1.02rem;
  color: #e8eef7;
}
.ep-banner__sync {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.55rem;
  font-size: 0.76rem;
  color: #94a3b8;
}
.ep-banner__ok {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.08rem 0.5rem;
  border-radius: 999px;
  background: rgb(38 187 255 / 0.14);
  border: 1px solid rgb(38 187 255 / 0.32);
  color: #7fd6ff;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.ep-banner__gear {
  display: grid;
  place-items: center;
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
}
.ep-banner__gear:hover,
.ep-banner__gear.on {
  color: #7fd6ff;
  border-color: rgb(38 187 255 / 0.45);
}
.ep-banner__manage {
  padding: 0.8rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(255 255 255 / 0.08);
  background: rgb(0 0 0 / 0.22);
}
.ep-stats {
  list-style: none;
  margin: 0;
  padding: 0.7rem 0 0;
  border-top: 1px solid rgb(255 255 255 / 0.08);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr));
  gap: 0.6rem 0.4rem;
}
.ep-stats li {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  padding: 0 0.4rem 0 0.9rem;
  border-left: 2px solid rgb(38 187 255 / 0.35);
}
.ep-stats span {
  font-size: 0.66rem;
  font-weight: 750;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #94a3b8;
}
.ep-stats strong {
  font-size: 1.25rem;
  line-height: 1.2;
  color: #e8eef7;
}
.ep-stats small {
  font-size: 0.8rem;
  color: #94a3b8;
}
.ep-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  align-items: center;
  justify-content: space-between;
}
.ep-search {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: min(100%, 22rem);
  padding: 0.45rem 0.75rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: rgb(255 255 255 / 0.04);
  color: #94a3b8;
}
.ep-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: #e8eef7;
  font-size: 0.9rem;
}
.ep-sort {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.2rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(255 255 255 / 0.1);
}
.ep-sort button {
  padding: 0.3rem 0.7rem;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: #94a3b8;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}
.ep-sort button.on {
  background: rgb(38 187 255 / 0.16);
  color: #7fd6ff;
}
.ep-empty {
  margin: 0;
  color: #94a3b8;
  font-size: 0.9rem;
}
.ep-grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(11.5rem, 1fr));
  gap: 0.85rem;
}
.ep-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  border-radius: 0.9rem;
  border: 1px solid rgb(255 255 255 / 0.1);
  background: rgb(10 14 22 / 0.72);
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.ep-card:hover {
  border-color: rgb(38 187 255 / 0.45);
  transform: translateY(-1px);
}
.ep-card__media {
  aspect-ratio: 3 / 4;
  background: rgb(255 255 255 / 0.04);
}
.ep-card__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.ep-card__ph {
  height: 100%;
  display: grid;
  place-items: center;
  color: #4b7396;
}
.ep-card__body {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding: 0.7rem 0.75rem 0.85rem;
}
.ep-card__title {
  font-size: 0.86rem;
  line-height: 1.25;
  color: #e8eef7;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.ep-card__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
}
.ep-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.18rem 0.45rem 0.18rem 0.32rem;
  border-radius: 999px;
  border: 1px solid rgb(38 187 255 / 0.32);
  background: rgb(38 187 255 / 0.12);
  color: #7fd6ff;
  font-size: 0.68rem;
  font-weight: 750;
  white-space: nowrap;
}
.ep-chip em {
  font-style: normal;
  opacity: 0.7;
}
.ep-chip--muted {
  border-color: rgb(148 163 184 / 0.28);
  background: rgb(148 163 184 / 0.1);
  color: #cbd5e1;
}
.ep-card__ach {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.7rem;
  color: #7fd6ff;
}
.ep-card__bar {
  height: 0.28rem;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.08);
  overflow: hidden;
}
.ep-card__bar > span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #26bbff, #7fd6ff);
}
.ep-card__noach {
  font-size: 0.7rem;
  color: #64748b;
}
</style>
