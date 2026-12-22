<script setup lang="ts">
/**
 * Özet sayfasının en üstü: radardaki oyunlardan çıkışına 7 gün ve daha az kalanlar,
 * radar sayfasındaki alevli kartla aynı görünümde. Yoksa hiç görünmez.
 */
import store from "~/store/store";
import PanelRadarList from "~/components/panel/PanelRadarList.vue";
import { getListDocs } from "~/utils/games/listStore";
import { resolveGameReleaseIso } from "~/utils/games/upcomingGames";
import { daysUntil, sortRadar } from "~/utils/games/radarSections";
import { isAbortError } from "~/utils/common/isAbortError";

const SOON_DAYS = 7;

const _store = store();
const games = ref<any[]>([]);

const isoOf = (g: any) => resolveGameReleaseIso(g);

const soon = computed(() =>
  games.value.filter((g) => {
    const d = daysUntil(isoOf(g));
    return d != null && d <= SOON_DAYS;
  })
);

const headline = computed(() => {
  const first = soon.value[0];
  if (!first) return "";
  const d = daysUntil(isoOf(first));
  if (d === 0) return tt("{0} bugün çıkıyor!", [first.name]);
  if (d === 1) return tt("{0} yarın çıkıyor!", [first.name]);
  return tt("{0} için son {1} gün!", [first.name, d]);
});

async function load(uid: string | undefined) {
  if (!uid) return;
  try {
    const snap = await getListDocs(uid, "upcoming_games");
    games.value = sortRadar(
      snap.docs.map((d) => ({ firestoreId: d.id, ...d.data() })) as any[],
      isoOf
    );
  } catch (error) {
    if (!isAbortError(error)) console.error("radar soon:", error);
  }
}

watch(() => _store.user?.uid, (uid) => void load(uid), { immediate: true });
</script>

<template>
  <section v-if="soon.length" class="radar-soon" aria-live="polite">
    <header class="radar-soon__head">
      <v-icon icon="mdi-fire" size="20" class="radar-soon__icon" />
      <div class="radar-soon__text">
        <h2>{{ headline }}</h2>
        <p>{{ tt("Radarındaki oyunların çıkışı yaklaşıyor") }}</p>
      </div>
      <NuxtLink to="/dashboard/radar" class="radar-soon__all">
        {{ tt("Radara git") }}
        <v-icon icon="mdi-arrow-right" size="16" />
      </NuxtLink>
    </header>
    <PanelRadarList :arr="soon" tone="upcoming" />
  </section>
</template>

<style scoped>
.radar-soon {
  display: grid;
  gap: 0.75rem;
  margin-bottom: 1.25rem;
}
.radar-soon__head {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.radar-soon__icon {
  color: #ff6a1f;
  filter: drop-shadow(0 0 6px rgb(255 90 30 / 0.7));
  animation: radarSoonFlicker 0.9s ease-in-out infinite alternate;
}
.radar-soon__text {
  min-width: 0;
  flex: 1;
}
.radar-soon__text h2 {
  margin: 0;
  font-size: clamp(1rem, 2.4vw, 1.2rem);
  font-weight: 900;
  color: #ff8a3d;
}
.radar-soon__text p {
  margin: 0.1rem 0 0;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-on-surface) / 0.62);
}
.radar-soon__all {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
  padding: 0.35rem 0.75rem;
  border-radius: 999px;
  border: 1px solid rgb(255 106 31 / 0.4);
  background: rgb(255 106 31 / 0.1);
  color: #ff8a3d;
  font-size: 0.8rem;
  font-weight: 800;
  text-decoration: none;
}
.radar-soon__all:hover {
  background: rgb(255 106 31 / 0.2);
}
:global(.panel-shell[data-theme="light"] .radar-soon__text h2),
:global(.panel-shell[data-theme="light"] .radar-soon__all) {
  color: #c2410c;
}
@keyframes radarSoonFlicker {
  from { opacity: 0.75; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1.08); }
}
@media (prefers-reduced-motion: reduce) {
  .radar-soon__icon { animation: none; }
}
@media (max-width: 599px) {
  .radar-soon__all { padding: 0.3rem 0.55rem; }
}
</style>
