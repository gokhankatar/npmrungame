<script setup lang="ts">
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import AchievementGauge from "~/components/panel/AchievementGauge.vue";
import GameStoryBars from "~/components/panel/GameStoryBars.vue";
import AchievementCardSkeleton from "~/components/panel/AchievementCardSkeleton.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePlatformImport } from "~/composables/platforms/usePlatformImport";
import { EPIC_GAMES_ICON } from "~/utils/panel/panelNav";

/** Masaüstü uygulamasından gelen oyunun başarım sayfası (Epic, Ubisoft) */
const props = defineProps<{ platform: "epic" | "ubisoft" }>();
const BRAND = {
  epic: { name: "Epic Games", short: "Epic", icon: EPIC_GAMES_ICON, tint: "#26bbff" },
  ubisoft: { name: "Ubisoft", short: "Ubisoft", icon: "mdi-ubisoft", tint: "#3b82f6" },
};
const brand = BRAND[props.platform];

const route = useRoute();
const { tx, locale } = useAppLocale();
const imp = usePlatformImport(props.platform);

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
  // Akış linkleri kalıcı externalGameId kullanır; eski linkler belge id'si
  return (
    imp.games.value.find((g) => g.id === id) ||
    imp.games.value.find((g) => g.externalGameId === id) ||
    null
  );
});

// `game` tanımlandıktan sonra çağrılmalı (getter hemen çalışıyor)
useSeoMeta({
  title: () => `${game.value?.title || brand.name} · ${brand.short} | npmrungame`,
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
  <div class="eg" :data-platform="platform">
    <NuxtLink :to="`/dashboard/platforms/${platform}`" class="eg-back">
      <v-icon icon="mdi-chevron-left" size="18" />
      {{ brand.name }}
    </NuxtLink>

    <div v-if="!ready && !game" class="eg-skel" aria-busy="true">
      <div class="eg-skel__head">
        <span class="eg-skel__cover" />
        <div class="eg-skel__lines"><i /><i /><i /></div>
      </div>
      <AchievementCardSkeleton />
    </div>
    <p v-else-if="!game" class="eg-empty">{{ tx("panel.epic.notFound") }}</p>

    <template v-if="game">
      <header class="eg-head eg-head--art k-dark">
        <PlatformHeroArt :game="game.title" :fallback="game.imageUrl || null" :tint="brand.tint" fade />
        <div class="eg-head__main">
          <h1 class="eg-name">{{ game.title }}</h1>
          <div class="eg-meta">
            <span class="eg-chip">
              <v-icon :icon="brand.icon" size="15" />
              {{ brand.name }}
            </span>
            <span v-if="playtimeLabel" class="eg-chip">
              <v-icon icon="mdi-clock-outline" size="15" />
              {{ playtimeLabel }}
              <em v-if="game.playtimeSource === 'playnite_local'">Playnite</em>
            </span>
          </div>

          <div v-if="known" class="eg-tstats">
            <span v-if="totalXp" class="eg-tchip eg-tchip--xp">
              <v-icon icon="mdi-star-four-points" size="15" />
              <strong>{{ earnedXp }}</strong>
              <em>XP</em>
              <small>/{{ totalXp || "—" }}</small>
            </span>
            <span class="eg-tchip eg-tchip--ach">
              <v-icon icon="mdi-check-decagram" size="15" />
              <strong>{{ unlockedCount }}</strong>
              <em>{{ tx("panel.epic.d.unlocked") }}</em>
              <small v-if="total">/{{ total }}</small>
            </span>
          </div>
          <!-- Ubisoft süresi baştan beri ölçülmediği için hikâye ilerlemesi yanıltır -->
          <GameStoryBars
            v-if="platform === 'epic'"
            :name="game.title"
            platform="epic"
            :minutes="game.playtimeSeconds ? Math.round(game.playtimeSeconds / 60) : null"
            :tint="brand.tint"
          />
        </div>
        <AchievementGauge v-if="known && total" class="eg-gauge" :pct="pct" :done="unlockedCount" :total="total" :color="brand.tint" />
      </header>

      <p v-if="!known" class="eg-empty">{{ platform === "ubisoft" ? tt("Bu oyunda henüz kazandığın bir başarım yok.") : tx("panel.epic.d.noAch") }}</p>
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
          <li
            v-for="(a, i) in items"
            :key="a.id"
            class="eg-epic"
            :class="{ 'eg-epic--off': a.unlocked !== true }"
            :style="{ '--i': i }"
          >
            <span class="eg-epic__wm" aria-hidden="true">
              <v-icon :icon="brand.icon" size="108" />
            </span>
            <div class="eg-epic__icon-wrap">
              <img
                v-if="a.iconUrl"
                class="eg-epic__icon"
                :src="a.iconUrl"
                alt=""
                loading="lazy"
                referrerpolicy="no-referrer"
              />
              <div v-else class="eg-epic__glyph" aria-hidden="true">
                <v-icon icon="mdi-trophy-variant" size="26" />
              </div>
              <span
                v-if="rarityLabel(a.rarityPercent)"
                class="eg-epic__rate"
              >
                {{ rarityLabel(a.rarityPercent) }}
              </span>
            </div>
            <div class="eg-epic__body">
              <p class="eg-epic__line">
                <b>{{ a.name || (a.unlocked === true ? `${locale === "en" ? "Achievement" : "Başarım"} #${a.id}` : tx("panel.epic.d.hidden")) }}</b>
                <span v-if="a.unlocked === true">{{ ` ${tt("isimli başarımı kazandın")}` }}</span>
              </p>
              <p v-if="a.description" class="eg-epic__desc">{{ a.description }}</p>
              <time
                v-if="a.unlocked && dateFmt(a.unlockedAt)"
                class="eg-epic__time"
                :datetime="a.unlockedAt || undefined"
              >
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
            </div>
            <span v-if="a.xp" class="eg-epic__xp">
              <v-icon icon="mdi-star-four-points" size="16" />
              {{ a.xp }} XP
            </span>
          </li>
        </ul>
      </template>
    </template>
  </div>
</template>

<style scoped>
.eg { --eb: 38 187 255; --el: #7fd6ff; --ed: #026a8d; }
.eg[data-platform="ubisoft"] { --eb: 59 130 246; --el: #8ab8ff; --ed: #1d4fa8; }
.eg {
  width: 100%;
  max-width: max(1280px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding-bottom: 2rem;
}
.eg-back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: color-mix(in oklab, var(--el) var(--ck), var(--ed));
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}
.eg-head {
  display: flex;
  gap: 0.85rem;
  align-items: flex-start;
}
/* Kompakt banner: oyunun geniş görseli, alt kenarı sayfaya karışır (Xbox oyun sayfasıyla aynı) */
.eg-head--art {
  position: relative;
  overflow: hidden;
  min-height: 12.5rem;
  padding: 1.6rem 1.4rem 2.6rem;
  border-radius: 1.2rem 1.2rem 0 0;
}
.eg-head--art > :not(.pha) {
  position: relative;
  z-index: 1;
}
/* Sağ altta yuvarlak başarım göstergesi */
.eg-head--art > .eg-gauge {
  position: absolute;
  right: 1.4rem;
  top: 1.4rem;
  z-index: 2;
}
.eg-head--art:has(> .eg-gauge) {
  padding-right: 7.5rem;
}
@media (max-width: 640px) {
  .eg-head--art > .eg-gauge {
    top: 0.8rem;
    right: 0.8rem;
    bottom: auto;
  }
  .eg-head--art:has(> .eg-gauge) {
    padding-right: 5.4rem;
  }
}
.eg-name {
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
  .eg-head--art {
    padding: 1rem 0.9rem 2.2rem;
  }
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
  border: 1px solid rgb(var(--eb) / 0.4);
  background: rgb(var(--eb) / 0.14);
  color: color-mix(in oklab, var(--el) var(--ck), var(--ed));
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
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
.eg-prog__row strong {
  color: color-mix(in oklab, var(--el) var(--ck), var(--ed));
  font-weight: 900;
}
.eg-prog__bar {
  height: 0.5rem;
  overflow: hidden;
  border-radius: 999px;
  background: rgb(var(--ink) / 0.1);
}
.eg-prog__bar > span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, rgb(var(--eb)), var(--el));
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
  border: 1px solid rgb(var(--ink) / 0.12);
  background: color-mix(in srgb, rgb(8 12 22 / 0.55) var(--dk), rgb(255 255 255 / 0.55));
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
  color: color-mix(in oklab, var(--el) var(--ck), var(--ed));
  border-color: rgb(var(--eb) / 0.4);
  background: rgb(var(--eb) / 0.1);
}
.eg-tchip--ach {
  color: color-mix(in oklab, #d6f2ff var(--tn), #0f172a);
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
  background: color-mix(in srgb, rgb(15 23 42 / 0.45) var(--dk), rgb(255 255 255 / 0.45));
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
  font: inherit;
  font-size: 0.78rem;
  font-weight: 750;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
}
.eg-filters button.on {
  border-color: rgb(var(--eb));
  background: linear-gradient(180deg, rgb(var(--eb)), color-mix(in srgb, rgb(var(--eb)) 70%, #000));
  color: #fff;
  box-shadow: 0 0 0 2px color-mix(in srgb, rgb(110 231 183 / 0.28) var(--gk), rgb(37 99 235 / 0.28)), 0 6px 14px color-mix(in srgb, rgb(5 150 105 / 0.28) var(--gk), rgb(37 99 235 / 0.28));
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
  border: 1px solid rgb(var(--eb) / 0.35);
  background: color-mix(in srgb, rgb(8 12 22 / 0.65) var(--dk), rgb(255 255 255 / 0.65));
  color: color-mix(in oklab, var(--el) var(--ck), var(--ed));
}
.eg-search input {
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
.eg-search input::placeholder {
  color: color-mix(in oklab, #64748b var(--tk), #0b1220);
}
.eg-empty {
  margin: 0.5rem 0 0;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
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
@media (min-width: 720px) {
  .eg-list {
    grid-template-columns: repeat(2, minmax(0, 1fr)); /* col-6 */
  }
}

/* Akış Epic kartı (dff-epic) */
.eg-epic {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: 0.85rem;
  align-items: center;
  min-height: 100%;
  padding: 0.85rem 1rem;
  border-radius: 0.55rem;
  background: linear-gradient(
    105deg,
    color-mix(in srgb, #121212 var(--dk), #fff) 0%,
    color-mix(in srgb, #16141c var(--dk), #fff) 55%,
    color-mix(in srgb, #1a1524 var(--dk), #fff) 100%
  );
  border: 1px solid rgba(167, 139, 250, 0.22);
  box-shadow: 0 10px 28px rgb(0 0 0 / calc(0.35 * var(--sh)));
  position: relative;
  overflow: hidden;
  isolation: isolate;
  color: color-mix(in oklab, rgba(226, 232, 240, 0.88) var(--tn), rgb(11 18 32 / 1));
  animation: eg-rise 0.35s ease both;
  animation-delay: calc(var(--i, 0) * 0.018s);
}
.eg-epic--off {
  opacity: 0.72;
  filter: saturate(0.75);
}
.eg-epic__wm {
  position: absolute;
  right: -0.55rem;
  bottom: -1.05rem;
  z-index: 0;
  color: color-mix(in oklab, #a78bfa var(--ck), #6845b5);
  opacity: 0.2;
  transform: rotate(-12deg);
  pointer-events: none;
  filter: drop-shadow(0 0 22px rgba(167, 139, 250, 0.35));
  -webkit-mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
  mask-image: linear-gradient(135deg, transparent 5%, #000 52%);
}
.eg-epic > :not(.eg-epic__wm) {
  position: relative;
  z-index: 1;
}
.eg-epic__icon-wrap {
  position: relative;
  flex-shrink: 0;
}
.eg-epic__icon {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.7rem;
  object-fit: cover;
  border: 1px solid rgba(167, 139, 250, 0.35);
  background: color-mix(in srgb, #0a0a0a var(--dk), #fff);
  display: block;
}
.eg-epic__glyph {
  width: 4.25rem;
  height: 4.25rem;
  border-radius: 0.7rem;
  display: grid;
  place-items: center;
  color: #fff;
  background:
    radial-gradient(circle at 50% 30%, rgba(96, 165, 250, 0.55), transparent 55%),
    radial-gradient(circle at 50% 70%, rgba(109, 40, 217, 0.35), color-mix(in srgb, #1a1a1a var(--dk), #fff) 70%);
  border: 1px solid rgba(167, 139, 250, 0.35);
}
.eg-epic__rate {
  position: absolute;
  left: 50%;
  bottom: -0.35rem;
  transform: translateX(-50%);
  padding: 0.08rem 0.35rem;
  border-radius: 999px;
  background: color-mix(in srgb, rgba(12, 8, 20, 0.92) var(--dk), rgb(255 255 255 / 0.92));
  border: 1px solid rgba(167, 139, 250, 0.45);
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  font-size: 0.6rem;
  font-weight: 850;
  white-space: nowrap;
}
.eg-epic__body {
  min-width: 0;
  align-self: center;
}
.eg-epic__line {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 650;
  line-height: 1.35;
}
.eg-epic__line b {
  font-weight: 850;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
}
.eg-epic__desc {
  margin: 0.15rem 0 0;
  font-size: 0.74rem;
  font-weight: 600;
  color: color-mix(in oklab, rgba(203, 213, 225, 0.85) var(--tn), rgb(11 18 32 / 1));
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.eg-epic__time {
  display: block;
  margin-top: 0.18rem;
  font-size: 0.66rem;
  font-weight: 700;
  color: color-mix(in oklab, rgba(148, 163, 184, 0.85) var(--tk), rgb(11 18 32 / 1));
}
.eg-epic__xp {
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  align-self: center;
  font-size: 0.92rem;
  font-weight: 850;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
  white-space: nowrap;
}
@keyframes eg-rise {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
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
  color: color-mix(in oklab, #ff8a9b var(--ck), #a82848);
  font-size: 0.7rem;
  font-weight: 750;
  text-decoration: none;
  line-height: 1.2;
}
.eg-ach__yt:hover {
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  border-color: color-mix(in srgb, #ff0033 55%, transparent);
  background: color-mix(in srgb, #ff0033 18%, transparent);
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
  background: linear-gradient(110deg, rgb(var(--ink) / 0.04) 20%, rgb(var(--ink) / 0.09) 45%, rgb(var(--ink) / 0.04) 70%);
  background-size: 220% 100%;
  animation: eg-shine 1.4s ease-in-out infinite;
  border: 1px solid rgb(var(--ink) / 0.06);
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
