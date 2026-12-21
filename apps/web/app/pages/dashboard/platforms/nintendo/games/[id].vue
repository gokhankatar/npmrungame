<script setup lang="ts">
/**
 * Nintendo oyun sayfası: Nintendo başarım vermez; bunun yerine oynama süresi ortalama bitirme
 * sürelerine (ana hikâye, ana + yan, %100) göre gösterilir.
 */
import PlatformHeroArt from "~/components/panel/PlatformHeroArt.vue";
import GameStoryBars from "~/components/panel/GameStoryBars.vue";
import PanelEmptyState from "~/components/panel/PanelEmptyState.vue";
import { useAppLocale } from "~/composables/ui/useAppLocale";
import { usePlatformImport } from "~/composables/platforms/usePlatformImport";

definePageMeta({
  layout: "panel",
  ssr: false,
  middleware: "auth",
});

const route = useRoute();
const { tx, locale } = useAppLocale();
const imp = usePlatformImport("nintendo");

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
  return imp.games.value.find((g) => g.id === id) || imp.games.value.find((g) => g.externalGameId === id) || null;
});

useSeoMeta({
  title: () => `${game.value?.title || "Nintendo"} · Nintendo | npmrungame`,
  robots: "noindex, nofollow",
});

const systemLabel = computed(() => {
  const s = String(game.value?.system || "");
  return s === "switch2" ? "Switch 2" : s === "switch" ? "Switch" : "Nintendo";
});
const minutes = computed(() => (game.value?.playtimeSeconds ? Math.round(game.value.playtimeSeconds / 60) : null));
const playtimeLabel = computed(() => {
  const m = minutes.value;
  if (!m) return "";
  return m < 60
    ? `${m} ${tx("panel.story.min")}`
    : `${new Intl.NumberFormat(locale.value === "en" ? "en-US" : "tr-TR").format(Math.round((m / 60) * 10) / 10)} ${tx("panel.story.h")}`;
});
const lastPlayed = computed(() => {
  const d = game.value?.lastPlayedDate;
  if (!d) return "";
  const t = Date.parse(d.length === 10 ? `${d}T00:00:00Z` : d);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString(locale.value === "en" ? "en-US" : "tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "";
});
</script>

<template>
  <div class="ng">
    <NuxtLink to="/dashboard/platforms/nintendo" class="ng-back">
      <v-icon icon="mdi-chevron-left" size="18" />
      {{ tx("panel.nav.platforms.nintendo") }}
    </NuxtLink>

    <div v-if="!ready && !game" class="ng-skel" aria-busy="true" />
    <p v-else-if="!game" class="ng-empty">{{ tx("panel.epic.notFound") }}</p>

    <template v-if="game">
      <header class="ng-head k-dark">
        <PlatformHeroArt :game="game.title" :fallback="game.imageUrl || null" tint="#e60012" logo="mdi-nintendo-switch" fade />
        <div class="ng-head__main">
          <h1 class="ng-name">{{ game.title }}</h1>
          <div class="ng-meta">
            <span class="ng-chip">
              <v-icon icon="mdi-nintendo-switch" size="15" />
              {{ systemLabel }}
            </span>
            <span v-if="playtimeLabel" class="ng-chip">
              <v-icon icon="mdi-clock-outline" size="15" />
              {{ playtimeLabel }}
            </span>
            <span v-if="lastPlayed" class="ng-chip">
              <v-icon icon="mdi-calendar-clock" size="15" />
              {{ lastPlayed }}
            </span>
          </div>
          <GameStoryBars :name="game.title" platform="nintendo" :minutes="minutes" tint="#ff4d5e" />
        </div>
      </header>
      <PanelEmptyState
        class="ng-empty-ach"
        icon="mdi-trophy-outline"
        :title="tx('panel.nintendo.noAchTitle')"
        :description="tx('panel.nintendo.noAchBody')"
        :tips="[
          { icon: 'mdi-clock-outline', text: tx('panel.nintendo.noAchTip1') },
          { icon: 'mdi-flag-checkered', text: tx('panel.nintendo.noAchTip2') },
        ]"
      />
    </template>
  </div>
</template>

<style scoped>
.ng {
  width: 100%;
  max-width: max(1280px * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding-bottom: 2rem;
}
.ng-back {
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.75rem;
  color: color-mix(in oklab, #ff8a95 var(--ck), #b0172a);
  font-size: 0.85rem;
  font-weight: 700;
  text-decoration: none;
}
/* Banner: Xbox / Epic oyun sayfalarıyla aynı, biraz daha uzun (altında başarım listesi yok) */
.ng-head {
  position: relative;
  overflow: hidden;
  min-height: 17rem;
  display: flex;
  align-items: flex-end;
  padding: 1.6rem 1.4rem 2.6rem;
  border-radius: 1.2rem 1.2rem 0 0;
}
.ng-head > :not(.pha) {
  position: relative;
  z-index: 1;
}
.ng-head__main {
  min-width: 0;
  flex: 1;
}
.ng-name {
  margin: 0;
  font-family: "Montserrat", "Segoe UI", ui-sans-serif, system-ui, sans-serif;
  font-size: clamp(1.3rem, 2.6vw, 1.75rem);
  font-weight: 700;
  line-height: 1.2;
  color: #f8fafc;
  text-shadow: 0 2px 14px rgb(0 0 0 / 0.6);
  overflow-wrap: anywhere;
}
.ng-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.55rem;
}
.ng-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.28rem 0.65rem 0.28rem 0.45rem;
  border-radius: 999px;
  border: 1px solid rgb(255 77 94 / 0.4);
  background: rgb(230 0 18 / 0.16);
  color: #ffb3ba;
  font-size: 0.74rem;
  font-weight: 750;
}
.ng-empty-ach {
  margin-top: 0.75rem;
}
.ng-note {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0.4rem 0 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.ng-empty {
  color: color-mix(in oklab, #94a3b8 var(--tk), #0b1220);
}
.ng-skel {
  min-height: 17rem;
  border-radius: 1.2rem 1.2rem 0 0;
  background: linear-gradient(180deg, rgb(var(--ink) / 0.07), transparent);
}
@media (max-width: 640px) {
  .ng-head {
    padding: 4rem 0.9rem 2.2rem;
  }
}
</style>
