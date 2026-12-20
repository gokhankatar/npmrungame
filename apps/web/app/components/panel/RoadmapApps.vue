<script setup lang="ts">
/** Uygulama hedefleri: kayıtlı oyuncu sayısına göre dolan barlar. Sayı ve hedef bilerek ekrana yazılmaz. */
import { collection, getCountFromServer } from "firebase/firestore";
import { APP_GOALS } from "~/utils/site/productRoadmap";
import { useAppLocale } from "~/composables/ui/useAppLocale";

const REFRESH_MS = 30_000;

const { $firestore } = useNuxtApp();
const { tx } = useAppLocale();
const players = ref<number | null>(null);
const failed = ref(false);
/** İlk çizimde barlar sıfırdan dolsun */
const ready = ref(false);
let timer: ReturnType<typeof setInterval> | undefined;

// Sayım sorgusu tüm kayıtlar için tek okuma ücretlenir; bu yüzden 30 sn'de bir yenilemek ucuz
async function refresh() {
  if (document.hidden || !$firestore) return;
  try {
    const snap = await getCountFromServer(collection($firestore as any, "registered_users"));
    players.value = snap.data().count;
    failed.value = false;
    requestAnimationFrame(() => (ready.value = true));
  } catch {
    failed.value = players.value === null;
  }
}
onMounted(() => {
  void refresh();
  timer = setInterval(refresh, REFRESH_MS);
  document.addEventListener("visibilitychange", refresh);
});
onUnmounted(() => {
  clearInterval(timer);
  document.removeEventListener("visibilitychange", refresh);
});

const goals = computed(() =>
  APP_GOALS.map((g) => {
    const ratio = Math.min(1, (players.value || 0) / g.players);
    const stage = ratio >= 1 ? "done" : ratio >= 0.8 ? "near" : ratio >= 0.5 ? "half" : "start";
    return { ...g, ratio, stage, stageText: tx(`panel.roadmap.apps.stage.${stage}`) };
  })
);
</script>

<template>
  <section class="ra" aria-labelledby="ra-title">
    <h2 id="ra-title">{{ tx("panel.roadmap.apps.title") }}</h2>
    <p v-if="failed" class="ra__fail">{{ tx("panel.roadmap.apps.fail") }}</p>
    <ul>
      <li v-for="g in goals" :key="g.id" :class="`ra--${g.id}`" :data-stage="g.stage">
        <span class="ra__icon" aria-hidden="true"><v-icon :icon="g.icon" size="34" /></span>
        <div class="ra__text">
          <h3>{{ tx(`panel.roadmap.apps.${g.id}.title`) }}</h3>
          <p>{{ tx(`panel.roadmap.apps.${g.id}.blurb`) }}</p>
        </div>
        <div class="ra__goal">
          <div class="ra__label">
            <span>{{ tx(g.stage === "done" ? "panel.roadmap.apps.reached" : "panel.roadmap.apps.remaining") }}</span>
            <strong v-if="players !== null">{{ g.stageText }}</strong>
          </div>
          <div class="ra__track" role="img" :aria-label="players === null ? tx('panel.roadmap.loading') : g.stageText">
            <i :style="{ width: ready ? `${Math.max(4, g.ratio * 100)}%` : '0%' }" />
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.ra { display: grid; gap: 0.75rem; }
.ra h2 { margin: 0; font-size: 0.92rem; font-weight: 850; color: var(--panel-text, #e8eef7); }
.ra__fail { margin: 0; color: var(--panel-muted, #94a3b8); font-size: 0.88rem; }
.ra ul { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr)); gap: 0.9rem; margin: 0; padding: 0; list-style: none; }
.ra li { --c: 14 165 233; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 1.1rem 1rem; padding: 1.35rem; border: 1px solid rgb(var(--c) / 0.35); border-radius: 1.25rem; background: radial-gradient(24rem 12rem at 0% 0%, rgb(var(--c) / 0.16), transparent 70%), var(--panel-card, #0c1220); }
.ra li.ra--mobile { --c: 168 85 247; }
.ra li[data-stage="done"] { --c: 16 185 129; }
.ra__icon { display: grid; place-items: center; width: 4rem; height: 4rem; border-radius: 1.1rem; background: rgb(var(--c)); color: color-mix(in oklab, #fff var(--tn), #0f172a); }
.ra h3 { margin: 0; color: var(--panel-text, #e8eef7); font-size: 1.15rem; font-weight: 850; line-height: 1.25; }
.ra__text p { margin: 0.25rem 0 0; color: var(--panel-muted, #94a3b8); font-size: 0.88rem; line-height: 1.5; }
.ra__goal { grid-column: 1 / -1; align-self: end; }
.ra__label { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2rem 1rem; margin-bottom: 0.55rem; font-size: 0.86rem; }
.ra__label span { color: var(--panel-muted, #94a3b8); font-weight: 650; }
.ra__label strong { color: var(--panel-text, #e8eef7); font-weight: 800; }
.ra__track { height: 1rem; overflow: hidden; border-radius: 99px; background: rgb(148 163 184 / 0.2); }
.ra__track i { position: relative; display: block; height: 100%; overflow: hidden; border-radius: 99px; background: rgb(var(--c)); transition: width 1.2s cubic-bezier(0.16, 1, 0.3, 1); }
.ra__track i::after { content: ""; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgb(255 255 255 / 0.45) 50%, transparent 70%); transform: translateX(-100%); animation: ra-shine 2.8s ease-in-out infinite; }
@keyframes ra-shine { 60%, 100% { transform: translateX(100%); } }
@media (max-width: 600px) { .ra li { padding: 1.1rem; } .ra__icon { width: 3.3rem; height: 3.3rem; } }
@media (prefers-reduced-motion: reduce) { .ra__track i { transition: none; } .ra__track i::after { animation: none; } }
</style>
