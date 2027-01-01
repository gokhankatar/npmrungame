<script setup lang="ts">
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import type { StoredPlatformGame } from "~/composables/platforms/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

/** Epic / Nintendo / Ubisoft kütüphanesi: Xbox/PlayStation sayfalarıyla aynı düzen (özet + kapaklı ızgara). */
const props = withDefaults(
  defineProps<{
    games: StoredPlatformGame[];
    syncText?: string;
    /** Connector yerel senkron durumu (sayfa açılışı) */
    pageSyncHint?: string;
    platform?: "epic" | "nintendo" | "ubisoft";
  }>(),
  { platform: "epic", pageSyncHint: "" }
);
const { tx, locale } = useAppLocale();
const NuxtLink = resolveComponent("NuxtLink");
const manageOpen = ref(false);
/** Nintendo ve Ubisoft'ta süre ve son oynama öne çıkar (Ubisoft başarımları ayrıca gösterilir) */
const noAch = computed(() => props.platform !== "epic");

const search = ref("");
const sort = ref<"recent" | "name" | "progress" | "hours">("recent");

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

function systemLabel(s: string) {
  if (s === "switch") return "Switch";
  if (s === "switch2") return "Switch 2";
  return "";
}

type Row = {
  id: string;
  title: string;
  img: string | null;
  system: string;
  known: boolean;
  unlocked: number;
  total: number;
  pct: number;
  xp: number;
  lastUnlockMs: number;
  lastPlayedMs: number;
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
    // Ubisoft: oyunun tam listesi bulunamadıysa yalnızca kazanılan sayısı bilinir
    const unlocked = a?.state === "known" ? a.unlocked || 0 : 0;
    const lastPlayedMs = g.lastPlayedDate
      ? Date.parse(
          g.lastPlayedDate.length === 10
            ? `${g.lastPlayedDate}T00:00:00Z`
            : g.lastPlayedDate
        )
      : 0;
    return {
      id: g.id,
      title: g.title,
      img: g.imageUrl,
      system: String(g.system || ""),
      known,
      unlocked,
      total,
      pct: total ? Math.round((unlocked / total) * 100) : 0,
      xp: unlockedItems.reduce((s, i) => s + (i.xp || 0), 0),
      lastUnlockMs: unlockedItems.reduce((m, i) => {
        const t = i.unlockedAt ? Date.parse(i.unlockedAt) : 0;
        return Number.isFinite(t) && t > m ? t : m;
      }, 0),
      lastPlayedMs: Number.isFinite(lastPlayedMs) ? lastPlayedMs : 0,
      seconds: g.playtimeSeconds,
      playnite: g.playtimeSource === "playnite_local",
      lastPlayed: g.lastPlayedDate,
    };
  })
);

/** Bannerın arka planı: en son oynanan oyun */
const lastRow = computed(() => [...rows.value].sort((a, b) => b.lastPlayedMs - a.lastPlayedMs)[0] || null);

const stats = computed(() => {
  const withAch = rows.value.filter((r) => r.known);
  const secs = rows.value.reduce((s, r) => s + (r.seconds && r.seconds > 0 ? r.seconds : 0), 0);
  const lastPlayed = rows.value.map((r) => r.lastPlayed || "").sort().pop() || "";
  let switchSec = 0;
  let switch2Sec = 0;
  for (const r of rows.value) {
    const s = r.seconds && r.seconds > 0 ? r.seconds : 0;
    if (r.system === "switch") switchSec += s;
    if (r.system === "switch2") switch2Sec += s;
  }
  return {
    games: rows.value.length,
    unlocked: (props.platform === "ubisoft" ? rows.value : withAch).reduce((s, r) => s + r.unlocked, 0),
    xp: withAch.reduce((s, r) => s + r.xp, 0),
    seconds: secs,
    lastPlayed,
    switchSec,
    switch2Sec,
  };
});

const filtered = computed(() => {
  const q = search.value.trim().toLocaleLowerCase("tr");
  let list = rows.value.filter((r) => !q || r.title.toLocaleLowerCase("tr").includes(q));
  list = [...list];
  if (sort.value === "name") {
    list.sort((a, b) => a.title.localeCompare(b.title, locale.value === "en" ? "en" : "tr"));
  } else if (sort.value === "hours") {
    list.sort((a, b) => (b.seconds || 0) - (a.seconds || 0) || a.title.localeCompare(b.title));
  } else if (sort.value === "progress") {
    list.sort((a, b) => Number(b.known) - Number(a.known) || b.pct - a.pct || a.title.localeCompare(b.title));
  } else if (noAch.value) {
    list.sort(
      (a, b) =>
        b.lastPlayedMs - a.lastPlayedMs ||
        (b.seconds || 0) - (a.seconds || 0) ||
        a.title.localeCompare(b.title)
    );
  } else {
    list.sort(
      (a, b) =>
        b.lastUnlockMs - a.lastUnlockMs ||
        Number(b.known) - Number(a.known) ||
        a.title.localeCompare(b.title)
    );
  }
  return list;
});

const BRAND = {
  epic: { title: "Epic Games", icon: EPIC_GAMES_ICON, tint: "#26bbff" },
  nintendo: { title: "Nintendo", icon: "mdi-nintendo-switch", tint: "#e60012" },
  ubisoft: { title: "Ubisoft", icon: "mdi-ubisoft", tint: "#3b82f6" },
};
const brandTitle = computed(() => BRAND[props.platform].title);
const brandIcon = computed(() => BRAND[props.platform].icon);
/** Ubisoft oyununun sayfası yalnızca başarım varsa açılır */
const hasPage = (r: Row) => props.platform !== "ubisoft" || r.unlocked > 0;
const gameHref = (r: Row) => `/dashboard/platforms/${props.platform}/games/${encodeURIComponent(r.id)}`;

watch(
  noAch,
  (n) => {
    if (n && sort.value === "progress") sort.value = "hours";
    if (!n && sort.value === "hours") sort.value = "progress";
  },
  { immediate: true }
);
</script>

<template>
  <div class="ep-hub" :data-platform="platform">
    <section class="ep-banner" :class="{ 'ep-banner--art k-dark': lastRow }">
      <PlatformHeroArt :game="lastRow?.title" :fallback="lastRow?.img" :tint="BRAND[platform].tint" :logo="manageOpen ? undefined : brandIcon" fade />
      <div class="ep-banner__top">
        <span class="ep-banner__logo"><v-icon :icon="brandIcon" size="26" /></span>
        <div class="ep-banner__id">
          <strong>{{ brandTitle }}</strong>
          <span v-if="syncText" class="ep-banner__sync">
            <span class="ep-banner__ok"><v-icon icon="mdi-check-circle" size="13" /> {{ tx("panel.import.comp.connected") }}</span>
            {{ syncText }}
          </span>
          <p v-if="pageSyncHint" class="ep-banner__hint ep-banner__hint--live">{{ pageSyncHint }}</p>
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
        <template v-if="!noAch">
          <li>
            <strong>{{ nf.format(stats.unlocked) }}</strong>
            <span>{{ tx("panel.epic.stat.unlocked") }}</span>
          </li>
          <li>
            <strong>{{ nf.format(stats.xp) }}</strong>
            <span>XP</span>
          </li>
        </template>
        <template v-else>
          <li v-if="platform === 'ubisoft' && stats.unlocked > 0">
            <strong>{{ nf.format(stats.unlocked) }}</strong>
            <span>{{ tt("Başarım") }}</span>
          </li>
          <li v-if="stats.switchSec > 0">
            <strong>{{ hoursLabel(stats.switchSec) }}</strong>
            <span>Switch</span>
          </li>
          <li v-if="stats.switch2Sec > 0">
            <strong>{{ hoursLabel(stats.switch2Sec) }}</strong>
            <span>Switch 2</span>
          </li>
        </template>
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
          {{
            noAch
              ? tx("panel.nintendo.sortRecent")
              : tx("panel.epic.sortRecent")
          }}
        </button>
        <button
          v-if="noAch"
          type="button"
          :class="{ on: sort === 'hours' }"
          @click="sort = 'hours'"
        >
          {{ tx("panel.nintendo.sortHours") }}
        </button>
        <button
          v-else
          type="button"
          :class="{ on: sort === 'progress' }"
          @click="sort = 'progress'"
        >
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
        <NuxtLink
          v-if="!noAch"
          :to="gameHref(r)"
          class="ep-card"
        >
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
              <span>{{ r.unlocked }}/{{ r.total }} · {{ pctText(r.pct) }}</span>
            </div>
            <span v-else class="ep-card__noach">{{ tx("panel.epic.noAch") }}</span>
          </div>
        </NuxtLink>
        <component :is="hasPage(r) ? NuxtLink : 'div'" v-else :to="hasPage(r) ? gameHref(r) : undefined" class="ep-card" :class="{ 'ep-card--static': !hasPage(r) }">
          <div class="ep-card__media">
            <img v-if="r.img" :src="r.img" :alt="r.title" loading="lazy" referrerpolicy="no-referrer" />
            <div v-else class="ep-card__ph" aria-hidden="true">
              <v-icon :icon="brandIcon" size="28" />
            </div>
            <span v-if="systemLabel(r.system)" class="ep-card__sys">{{ systemLabel(r.system) }}</span>
          </div>
          <div class="ep-card__body">
            <strong class="ep-card__title">{{ r.title }}</strong>
            <div v-if="hoursLabel(r.seconds) || r.lastPlayed" class="ep-card__chips">
              <span v-if="hoursLabel(r.seconds)" class="ep-chip">
                <v-icon icon="mdi-clock-outline" size="13" />
                {{ hoursLabel(r.seconds) }}
              </span>
              <span v-if="r.lastPlayed" class="ep-chip ep-chip--muted">
                <v-icon icon="mdi-calendar-clock" size="13" />
                {{ dateFmt(r.lastPlayed) }}
              </span>
            </div>
            <span v-if="platform === 'nintendo'" class="ep-card__noach">{{ tx("panel.nintendo.noAch") }}</span>
            <div v-else-if="r.known" class="ep-card__ach">
              <div class="ep-card__bar"><span :style="{ width: `${r.pct}%` }" /></div>
              <span>{{ r.unlocked }}/{{ r.total }} · {{ pctText(r.pct) }}</span>
            </div>
            <span v-else-if="r.unlocked" class="ep-card__noach">{{ r.unlocked }} {{ tt("başarım") }}</span>
            <span v-else-if="!hoursLabel(r.seconds)" class="ep-card__noach">{{ tx("panel.ubisoft.noTime") }}</span>
          </div>
        </component>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.ep-hub[data-platform="nintendo"] { --pb: 230 0 18; --pl: #ff8a95; --pd: #a92941; }
.ep-hub[data-platform="ubisoft"] { --pb: 59 130 246; --pl: #8ab8ff; --pd: #1d4fa8; }
.ep-hub {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
/* Büyük banner: son oynanan oyunun görseli, alt kenarı sayfaya karışır (Xbox'takiyle aynı) */
.ep-banner--art {
  position: relative;
  overflow: hidden;
  justify-content: flex-end;
  min-height: clamp(15rem, 30vw, 21rem);
  margin-bottom: -0.5rem;
  padding: 1.4rem 1.5rem 3.2rem;
  border: 0 !important;
  border-radius: 1.25rem 1.25rem 0 0;
  background: transparent !important;
}
.ep-banner--art .ep-banner__logo {
  display: none;
}
.ep-banner--art .ep-banner__id > strong {
  font-size: clamp(1.4rem, 2.8vw, 1.9rem);
  color: #f8fafc;
  text-shadow: 0 2px 14px rgb(0 0 0 / 0.6);
}
.ep-banner--art .ep-stats {
  border-top-color: rgb(255 255 255 / 0.12);
}
@media (max-width: 640px) {
  .ep-banner--art {
    padding: 4rem 0.9rem 2.4rem;
  }
  .ep-banner--art:has(.ep-stats > li:nth-child(3):last-child) {
    padding-bottom: 4.4rem;
  }
  /* Üç bilgi tek satıra sığar; alta düşen, görselin silinen kenarında okunmuyordu */
  .ep-banner--art .ep-stats:has(> li:nth-child(3):last-child) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .ep-banner--art .ep-stats:has(> li:nth-child(3):last-child) li {
    padding: 0 0 0 0.5rem;
  }
  .ep-banner--art .ep-stats:has(> li:nth-child(3):last-child) span {
    font-size: 0.58rem;
    letter-spacing: 0;
    white-space: nowrap;
  }
  .ep-banner--art .ep-stats:has(> li:nth-child(3):last-child) strong {
    font-size: 0.9rem;
    white-space: nowrap;
  }
}
.ep-banner--art > :not(.pha) {
  position: relative;
  z-index: 1;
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
    color-mix(in srgb, rgb(10 14 22 / 0.78) var(--dk), rgb(255 255 255 / 0.78));
}
.ep-hub:not([data-platform="epic"]) .ep-banner {
  border-color: rgb(var(--pb) / 0.28);
  background:
    radial-gradient(120% 140% at 0% 0%, rgb(var(--pb) / 0.16), transparent 55%),
    color-mix(in srgb, rgb(10 14 22 / 0.78) var(--dk), rgb(255 255 255 / 0.78));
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
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.05);
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}
.ep-hub:not([data-platform="epic"]) .ep-banner__logo {
  color: color-mix(in oklab, var(--pl) var(--ck), var(--pd));
  border-color: rgb(var(--pb) / 0.35);
  background: rgb(var(--pb) / 0.12);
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
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
}
.ep-banner__sync {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.2rem 0.55rem;
  font-size: 0.76rem;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.ep-banner__hint {
  margin: 0.2rem 0 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
  max-width: 36rem;
}
.ep-banner__hint--live {
  color: color-mix(in oklab, #34d399 var(--ck), #02724f);
}
.ep-banner__ok {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  padding: 0.08rem 0.5rem;
  border-radius: 999px;
  background: rgb(38 187 255 / 0.14);
  border: 1px solid rgb(38 187 255 / 0.32);
  color: color-mix(in oklab, #7fd6ff var(--ck), #026a8d);
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.ep-hub:not([data-platform="epic"]) .ep-banner__ok {
  background: rgb(var(--pb) / 0.14);
  border-color: rgb(var(--pb) / 0.35);
  color: color-mix(in oklab, var(--pl) var(--ck), var(--pd));
}
.ep-banner__gear {
  display: grid;
  place-items: center;
  width: 2.2rem;
  height: 2.2rem;
  border-radius: 0.7rem;
  border: 1px solid rgb(var(--ink) / 0.12);
  background: transparent;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  cursor: pointer;
}
.ep-banner__gear:hover,
.ep-banner__gear.on {
  color: color-mix(in oklab, #7fd6ff var(--ck), #026a8d);
  border-color: rgb(38 187 255 / 0.45);
}
.ep-hub:not([data-platform="epic"]) .ep-banner__gear:hover,
.ep-hub:not([data-platform="epic"]) .ep-banner__gear.on {
  color: color-mix(in oklab, var(--pl) var(--ck), var(--pd));
  border-color: rgb(var(--pb) / 0.45);
}
.ep-banner__manage {
  padding: 0.8rem;
  border-radius: 0.9rem;
  border: 1px solid rgb(var(--ink) / 0.08);
  background: rgb(var(--shade) / calc(0.22 * var(--sh)));
}
/* Banner görselinin üstünde: koyu buzlu cam, içerik arka plandan ayrışsın */
.ep-banner--art .ep-banner__manage {
  border-color: rgb(255 255 255 / 0.12);
  background: rgb(8 12 22 / 0.86);
  -webkit-backdrop-filter: blur(14px) saturate(1.1);
  backdrop-filter: blur(14px) saturate(1.1);
  box-shadow: 0 18px 40px rgb(0 0 0 / 0.45);
}
.ep-stats {
  list-style: none;
  margin: 0;
  padding: 0.7rem 0 0;
  border-top: 1px solid rgb(var(--ink) / 0.08);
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
.ep-hub:not([data-platform="epic"]) .ep-stats li {
  border-left-color: rgb(var(--pb) / 0.4);
}
.ep-stats span {
  font-size: 0.66rem;
  font-weight: 750;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.ep-stats strong {
  font-size: 1.25rem;
  line-height: 1.2;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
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
  border: 1px solid rgb(var(--ink) / 0.12);
  background: rgb(var(--ink) / 0.04);
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.ep-search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
  font-size: 0.9rem;
}
.ep-sort {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.2rem;
  border-radius: 0.75rem;
  border: 1px solid rgb(var(--ink) / 0.1);
}
.ep-sort button {
  padding: 0.3rem 0.7rem;
  border: 0;
  border-radius: 0.55rem;
  background: transparent;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}
.ep-sort button.on {
  background: rgb(38 187 255 / 0.16);
  color: color-mix(in oklab, #7fd6ff var(--ck), #026a8d);
}
.ep-hub:not([data-platform="epic"]) .ep-sort button.on {
  background: rgb(var(--pb) / 0.16);
  color: color-mix(in oklab, var(--pl) var(--ck), var(--pd));
}
.ep-empty {
  margin: 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
  border: 1px solid rgb(var(--ink) / 0.1);
  background: color-mix(in srgb, rgb(10 14 22 / 0.72) var(--dk), rgb(255 255 255 / 0.72));
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s ease, transform 0.15s ease;
}
.ep-card:hover {
  border-color: rgb(38 187 255 / 0.45);
  transform: translateY(-1px);
}
.ep-hub:not([data-platform="epic"]) .ep-card:hover {
  border-color: rgb(var(--pb) / 0.45);
}
.ep-card--static {
  cursor: default;
}
.ep-card--static:hover {
  transform: none;
}
.ep-card__media {
  position: relative;
  aspect-ratio: 3 / 4;
  background: rgb(var(--ink) / 0.04);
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
  color: color-mix(in oklab, #4b7396 var(--ck), #286595);
}
.ep-hub:not([data-platform="epic"]) .ep-card__ph {
  color: color-mix(in srgb, var(--pl) 55%, #64748b);
}
.ep-card__sys {
  position: absolute;
  left: 0.45rem;
  bottom: 0.45rem;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  background: rgb(0 0 0 / 0.65);
  border: 1px solid rgb(var(--ink) / 0.18);
  color: #f8fafc;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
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
  color: color-mix(in oklab, #e8eef7 var(--tn), #0f172a);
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
  color: color-mix(in oklab, #7fd6ff var(--ck), #026a8d);
  font-size: 0.68rem;
  font-weight: 750;
  white-space: nowrap;
}
.ep-hub:not([data-platform="epic"]) .ep-chip {
  border-color: rgb(var(--pb) / 0.35);
  background: rgb(var(--pb) / 0.12);
  color: color-mix(in oklab, var(--pl) var(--ck), var(--pd));
}
.ep-chip em {
  font-style: normal;
  opacity: 0.7;
}
.ep-chip--muted {
  border-color: rgb(148 163 184 / 0.28);
  background: rgb(148 163 184 / 0.1);
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
.ep-card__ach {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 0.7rem;
  color: color-mix(in oklab, #7fd6ff var(--ck), #026a8d);
}
.ep-card__bar {
  height: 0.28rem;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.08);
  overflow: hidden;
}
.ep-card__bar > span {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #26bbff, #7fd6ff);
}
.ep-card__noach {
  font-size: 0.7rem;
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}
</style>
