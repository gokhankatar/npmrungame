<script setup lang="ts">
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import { useAppLocale } from "~/composables/useAppLocale";
import { usePlatformImport } from "~/composables/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panelNav";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const route = useRoute();
const { tx, locale } = useAppLocale();
const imp = usePlatformImport("epic");

const ready = ref(false);
async function boot() {
  try {
    await imp.load();
  } finally {
    ready.value = true;
  }
}
onMounted(() => {
  if (imp.uid.value) return void boot();
  const stop = watch(imp.uid, (v) => {
    if (v) {
      stop();
      boot();
    }
  });
  setTimeout(() => {
    stop();
    ready.value = true;
  }, 6000);
});

const game = computed(() => {
  const id = String(route.params.id || "");
  return imp.games.value.find((g) => g.id === id) || null;
});

// `game` tanımlandıktan sonra çağrılmalı (getter hemen çalışıyor)
useSeoMeta({
  title: () => `${game.value?.title || tx("panel.nav.platforms.epic")} · Epic | npmrungame`,
  robots: "noindex, nofollow",
});

const filter = ref<"all" | "unlocked" | "locked">("all");
const search = ref("");

const fmt = (key: string, vars: Record<string, string | number>) =>
  Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), tx(key));

const dateFmt = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale.value === "en" ? "en-GB" : "tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const ach = computed(() => game.value?.achievements || null);
const known = computed(() => !!ach.value && ach.value.state === "known");
const total = computed(() => (known.value ? ach.value?.total || 0 : 0));
const unlockedCount = computed(() => (known.value ? ach.value?.unlocked || 0 : 0));
const pct = computed(() => (total.value ? Math.round((unlockedCount.value / total.value) * 100) : 0));
const earnedXp = computed(() =>
  (ach.value?.items || []).filter((i) => i.unlocked === true).reduce((s, i) => s + (i.xp || 0), 0)
);
const totalXp = computed(() => (ach.value?.items || []).reduce((s, i) => s + (i.xp || 0), 0));

const playtimeLabel = computed(() => {
  const sec = game.value?.playtimeSeconds;
  if (sec == null || sec <= 0) return "";
  const h = sec / 3600;
  return h < 1
    ? `${Math.round(sec / 60)} ${tx("panel.epic.min")}`
    : `${new Intl.NumberFormat(locale.value === "en" ? "en-US" : "tr-TR").format(Math.round(h * 10) / 10)} ${tx("panel.epic.hour")}`;
});

const rarityLabel = (p: number | null | undefined) => {
  if (p == null || !Number.isFinite(p)) return "";
  return p < 10 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
};

const items = computed(() => {
  const q = search.value.trim().toLocaleLowerCase("tr");
  let list = [...(ach.value?.items || [])];
  if (filter.value === "unlocked") list = list.filter((i) => i.unlocked === true);
  if (filter.value === "locked") list = list.filter((i) => i.unlocked !== true);
  if (q) {
    list = list.filter(
      (i) =>
        (i.name || "").toLocaleLowerCase("tr").includes(q) ||
        (i.description || "").toLocaleLowerCase("tr").includes(q)
    );
  }
  list.sort((a, b) => {
    const ua = a.unlocked === true;
    const ub = b.unlocked === true;
    if (ua !== ub) return ua ? -1 : 1;
    return (Date.parse(b.unlockedAt || "") || 0) - (Date.parse(a.unlockedAt || "") || 0);
  });
  return list;
});

function youtubeGuideUrl(name: string) {
  const q = [game.value?.title, name, "how to unlock", "achievement guide"].filter(Boolean).join(" ");
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
}
const canGuide = (i: { unlocked?: boolean | null; hidden?: boolean | null; name?: string | null }) =>
  i.unlocked !== true && !i.hidden && (i.name || "").trim().length >= 2;
</script>

<template>
  <div class="eg">
    <NuxtLink to="/dashboard/platforms/epic" class="eg-back">
      <v-icon icon="mdi-chevron-left" size="18" />
      {{ tx("panel.epic.back") }}
    </NuxtLink>

    <div v-if="!ready && !game" class="eg-skel" aria-busy="true">
      <div class="eg-skel__head">
        <span class="eg-skel__cover" />
        <div class="eg-skel__lines"><i /><i /><i /></div>
      </div>
      <ul class="eg-skel__grid"><li v-for="n in 9" :key="n" /></ul>
    </div>
    <p v-else-if="!game" class="eg-empty">{{ tx("panel.epic.notFound") }}</p>

    <template v-if="game">
      <header class="eg-head">
        <img
          v-if="game.imageUrl"
          :src="game.imageUrl"
          :alt="game.title"
          class="eg-cover"
          referrerpolicy="no-referrer"
        />
        <div class="eg-head__main">
          <PanelPageTitle :text="game.title" />
          <div class="eg-meta">
            <span class="eg-chip">
              <v-icon :icon="EPIC_GAMES_ICON" size="15" />
              Epic Games
            </span>
            <span v-if="known" class="eg-chip">
              <v-icon icon="mdi-percent-outline" size="15" />
              {{ pct }}%
            </span>
            <span v-if="playtimeLabel" class="eg-chip">
              <v-icon icon="mdi-clock-outline" size="15" />
              {{ playtimeLabel }}
              <em v-if="game.playtimeSource === 'playnite_local'">Playnite</em>
            </span>
          </div>

          <div v-if="known" class="eg-prog" role="progressbar" :aria-valuemin="0" :aria-valuemax="total" :aria-valuenow="unlockedCount">
            <div class="eg-prog__row">
              <span>{{ fmt("panel.epic.d.progressShort", { u: unlockedCount, t: total }) }}</span>
              <strong>{{ pct }}%</strong>
            </div>
            <div class="eg-prog__bar"><span :style="{ width: `${pct}%` }" /></div>
          </div>

          <div v-if="known" class="eg-tstats">
            <span class="eg-tchip eg-tchip--xp">
              <v-icon icon="mdi-star-four-points" size="15" />
              <strong>{{ earnedXp }}</strong>
              <em>XP</em>
              <small>/{{ totalXp || "—" }}</small>
            </span>
            <span class="eg-tchip eg-tchip--ach">
              <v-icon icon="mdi-check-decagram" size="15" />
              <strong>{{ unlockedCount }}</strong>
              <em>{{ tx("panel.epic.d.unlocked") }}</em>
              <small>/{{ total }}</small>
            </span>
          </div>
        </div>
      </header>

      <p v-if="!known" class="eg-empty">{{ tx("panel.epic.d.noAch") }}</p>
      <template v-else>
        <div class="eg-toolbar">
          <div class="eg-filters">
            <button type="button" :class="{ on: filter === 'all' }" @click="filter = 'all'">
              <v-icon icon="mdi-view-list-outline" size="16" /> {{ tx("panel.epic.d.all") }}
            </button>
            <button type="button" :class="{ on: filter === 'unlocked' }" @click="filter = 'unlocked'">
              <v-icon icon="mdi-check-circle-outline" size="16" /> {{ tx("panel.epic.d.unlocked") }}
            </button>
            <button type="button" :class="{ on: filter === 'locked' }" @click="filter = 'locked'">
              <v-icon icon="mdi-lock-outline" size="16" /> {{ tx("panel.epic.d.locked") }}
            </button>
          </div>
          <label class="eg-search">
            <v-icon icon="mdi-magnify" size="18" />
            <input v-model="search" type="search" :placeholder="tx('panel.epic.d.search')" autocomplete="off" />
          </label>
        </div>

        <p v-if="!items.length" class="eg-empty">{{ tx("panel.epic.empty") }}</p>
        <ul v-else class="eg-list">
          <li v-for="a in items" :key="a.id" class="eg-ach" :class="{ 'eg-ach--on': a.unlocked === true }">
            <img v-if="a.iconUrl" :src="a.iconUrl" alt="" loading="lazy" referrerpolicy="no-referrer" />
            <span v-else class="eg-ach__ph" aria-hidden="true"><v-icon icon="mdi-trophy-outline" size="18" /></span>
            <div class="eg-ach__body">
              <strong>{{ a.name || tx("panel.epic.d.hidden") }}</strong>
              <p v-if="a.description">{{ a.description }}</p>
              <time v-if="a.unlocked && dateFmt(a.unlockedAt)" class="eg-ach__when" :datetime="a.unlockedAt || undefined">
                <v-icon icon="mdi-calendar-check" size="13" />
                {{ fmt("panel.epic.d.unlockedOn", { d: dateFmt(a.unlockedAt) }) }}
              </time>
              <a
                v-if="canGuide(a)"
                class="eg-ach__yt"
                :href="youtubeGuideUrl(a.name || '')"
                target="_blank"
                rel="noopener noreferrer"
                :title="tx('panel.home.missedAch.ytTitle')"
              >
                <v-icon icon="mdi-youtube" size="15" />
                {{ tx("panel.home.missedAch.ytCta") }}
              </a>
              <small>
                <em><v-icon icon="mdi-star-four-points" size="12" /> {{ a.xp ?? 0 }} XP</em>
                <template v-if="rarityLabel(a.rarityPercent)"> · {{ rarityLabel(a.rarityPercent) }}</template>
              </small>
            </div>
            <v-icon v-if="a.unlocked" icon="mdi-check-circle" size="20" color="#7fd6ff" />
          </li>
        </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.eg {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  padding-bottom: 2rem;
}
.eg-back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: #7fd6ff;
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}
.eg-head {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
}
.eg-cover {
  width: 5rem;
  aspect-ratio: 3 / 4;
  border-radius: 0.75rem;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid rgb(38 187 255 / 0.35);
}
.eg-head__main {
  min-width: 0;
  flex: 1;
}
.eg-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}
.eg-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgb(38 187 255 / 0.4);
  background: rgb(38 187 255 / 0.14);
  color: #7fd6ff;
  font-size: 0.74rem;
  font-weight: 750;
}
.eg-prog {
  margin-top: 0.7rem;
  max-width: 28rem;
}
.eg-prog__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.3rem;
  font-size: 0.78rem;
  font-weight: 750;
  color: #cbd5e1;
}
.eg-prog__row strong {
  color: #7fd6ff;
  font-weight: 900;
}
.eg-prog__bar {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(255 255 255 / 0.1);
}
.eg-prog__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #0a9be0, #7fd6ff);
  transition: width 0.4s ease;
}
.eg-tstats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}
.eg-tchip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  min-height: 1.85rem;
  padding: 0.28rem 0.7rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.12);
  background: rgb(8 12 22 / 0.55);
  font-size: 0.74rem;
  font-weight: 750;
}
.eg-tchip strong {
  font-weight: 900;
  letter-spacing: -0.02em;
}
.eg-tchip em {
  font-style: normal;
  opacity: 0.88;
}
.eg-tchip small {
  opacity: 0.55;
  font-size: 0.68rem;
  font-weight: 700;
}
.eg-tchip--xp {
  color: #7fd6ff;
  border-color: rgb(38 187 255 / 0.4);
  background: rgb(38 187 255 / 0.1);
}
.eg-tchip--ach {
  color: #d6f2ff;
  border-color: rgb(127 214 255 / 0.28);
}
.eg-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 0.85rem;
  margin: 0.9rem 0;
}
.eg-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
.eg-filters button {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid rgb(148 163 184 / 0.28);
  border-radius: 999px;
  padding: 0.4rem 0.85rem;
  background: rgb(15 23 42 / 0.45);
  color: #94a3b8;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.eg-filters button.on {
  border-color: #0a9be0;
  background: linear-gradient(180deg, #26bbff 0%, #0378b8 100%);
  color: #fff;
  box-shadow: 0 0 0 2px rgb(110 231 183 / 0.28), 0 6px 14px rgb(5 150 105 / 0.28);
}
.eg-search {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  flex: 1 1 14rem;
  max-width: 22rem;
  min-height: 2.35rem;
  padding: 0.35rem 0.75rem 0.35rem 0.65rem;
  border-radius: 999px;
  border: 1px solid rgb(38 187 255 / 0.35);
  background: rgb(8 12 22 / 0.65);
  color: #7fd6ff;
}
.eg-search input {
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
.eg-search input::placeholder {
  color: #64748b;
}
.eg-empty {
  margin: 0.5rem 0 0;
  color: #94a3b8;
  font-size: 0.9rem;
}
.eg-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.75rem;
}
@media (min-width: 700px) {
  .eg-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (min-width: 1100px) {
  .eg-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.eg-ach {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr) auto;
  column-gap: 0.95rem;
  align-items: start;
  min-height: 100%;
  padding: 0.9rem 1rem;
  border-radius: 14px;
  border: 1px solid rgb(148 163 184 / 0.14);
  background: #101418;
  opacity: 0.72;
}
.eg-ach--on {
  opacity: 1;
  border-color: rgb(148 163 184 / 0.22);
  background: #12161c;
}
.eg-ach img,
.eg-ach__ph {
  width: 72px;
  height: 72px;
  border-radius: 12px;
  object-fit: contain;
  background: #000;
  flex-shrink: 0;
}
.eg-ach__ph {
  display: grid;
  place-items: center;
  background: rgb(38 187 255 / 0.16);
  color: #7fd6ff;
}
.eg-ach__body {
  min-width: 0;
}
.eg-ach__body strong {
  display: block;
  font-size: 0.88rem;
  line-height: 1.25;
  color: #e8eef7;
}
.eg-ach__body p {
  margin: 0.2rem 0 0;
  color: #94a3b8;
  font-size: 0.75rem;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.eg-ach__when {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  margin-top: 0.35rem;
  color: #7fd6ff;
  font-size: 0.72rem;
  font-weight: 750;
  line-height: 1.2;
}
.eg-ach__yt {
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
.eg-ach__yt:hover {
  color: #fff;
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
}
.eg-ach__body small {
  display: block;
  margin-top: 0.2rem;
  color: #64748b;
  font-size: 0.7rem;
}
.eg-ach__body em {
  display: inline-flex;
  align-items: center;
  gap: 0.2rem;
  font-style: normal;
  font-weight: 800;
  color: #7fd6ff;
}
.eg-skel__head {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
  margin-bottom: 1.1rem;
}
.eg-skel__cover,
.eg-skel__lines i,
.eg-skel__grid li {
  display: block;
  background: linear-gradient(110deg, rgb(255 255 255 / 0.04) 20%, rgb(255 255 255 / 0.09) 45%, rgb(255 255 255 / 0.04) 70%);
  background-size: 220% 100%;
  animation: eg-shine 1.4s ease-in-out infinite;
  border: 1px solid rgb(255 255 255 / 0.06);
}
.eg-skel__cover {
  width: 5rem;
  aspect-ratio: 3 / 4;
  border-radius: 0.75rem;
}
.eg-skel__lines {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.eg-skel__lines i {
  height: 1rem;
  border-radius: 999px;
  width: 60%;
}
.eg-skel__lines i:first-child {
  height: 2rem;
  width: 22rem;
  max-width: 90%;
}
.eg-skel__lines i:last-child {
  width: 14rem;
}
.eg-skel__grid {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr));
  gap: 0.75rem;
}
.eg-skel__grid li {
  height: 6.2rem;
  border-radius: 14px;
}
@keyframes eg-shine {
  0% {
    background-position: 120% 0;
  }
  100% {
    background-position: -120% 0;
  }
}
@media (max-width: 560px) {
  .eg-head {
    flex-direction: column;
  }
}
</style>
