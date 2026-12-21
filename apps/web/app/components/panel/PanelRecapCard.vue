<script setup lang="ts">
/** Özet: "Yıl özetin hazır" kartı. Yalnızca açık dönemde (15 Aralık – 31 Ocak) ve şartları tutan üyeye çizilir. */
import { RECAP_YEAR, recapOpen, type RecapData } from "~/utils/recap/recapRules";

const { $auth } = useNuxtApp() as any;
const data = ref<(RecapData & { open: true }) | null>(null);

const covers = computed(() =>
  (data.value?.games || [])
    .map((g) => g.cover)
    .filter(Boolean)
    .slice(0, 5) as string[]
);

onMounted(async () => {
  if (!recapOpen()) return;
  try {
    const token = (await $auth?.currentUser?.getIdToken?.().catch(() => null)) || "";
    if (!token) return;
    const res = (await $fetch("/api/recap/year", { headers: { Authorization: `Bearer ${token}` }, retry: 0 })) as any;
    if (res?.open && res.eligible && res.totals) data.value = res;
  } catch {
    /* kart gösterilmez */
  }
});
</script>

<template>
  <NuxtLink v-if="data && data.totals" to="/dashboard/yil-ozeti" class="prc k-dark" :aria-label="tt('Yıl özetin hazır')">
    <span class="prc__glow" aria-hidden="true" />
    <div class="prc__covers" aria-hidden="true">
      <img v-for="(c, i) in covers" :key="c" :src="c" alt="" :style="{ '--i': i }" loading="lazy" referrerpolicy="no-referrer" />
    </div>
    <div class="prc__copy">
      <p class="prc__eyebrow">
        <v-icon icon="mdi-movie-open-star-outline" size="15" />
        npmrungame · {{ RECAP_YEAR }}
      </p>
      <h2 class="prc__title">{{ tt("Yıl özetin hazır") }} 🎬</h2>
      <p class="prc__lead">
        {{ data.totals.games }} {{ tt("oyun") }} · {{ data.totals.hours }} {{ tt("saat") }}.
        {{ tt("Bu yılın videosu seni bekliyor. İzle, paylaş.") }}
      </p>
    </div>
    <span class="prc__cta">
      <v-icon icon="mdi-play" size="18" />
      {{ tt("İzle") }}
    </span>
  </NuxtLink>
</template>

<style scoped>
.prc {
  position: relative;
  display: flex;
  align-items: center;
  gap: 18px;
  overflow: hidden;
  padding: 20px 22px;
  border-radius: 20px;
  color: #fff;
  text-decoration: none;
  background: linear-gradient(120deg, #1a0b2e 0%, #3b0f4f 45%, #5b1a2f 100%);
  border: 1px solid rgba(255, 210, 120, 0.28);
  box-shadow: 0 18px 40px -22px rgba(170, 60, 200, 0.6);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.prc:hover {
  transform: translateY(-2px);
  box-shadow: 0 22px 46px -20px rgba(200, 80, 220, 0.7);
}
.prc__glow {
  position: absolute;
  inset: -40% -10% auto auto;
  width: 60%;
  height: 180%;
  background: radial-gradient(closest-side, rgba(255, 190, 90, 0.28), transparent);
  pointer-events: none;
}
.prc__covers {
  position: relative;
  flex: 0 0 auto;
  width: 150px;
  height: 92px;
}
.prc__covers img {
  position: absolute;
  top: 0;
  left: calc(var(--i) * 24px);
  width: 62px;
  height: 88px;
  object-fit: cover;
  border-radius: 8px;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.5);
  transform: rotate(calc((var(--i) - 2) * 4deg));
  border: 1px solid rgba(255, 255, 255, 0.18);
}
.prc__copy {
  position: relative;
  flex: 1 1 auto;
  min-width: 0;
}
.prc__eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 4px;
  font-size: 12px;
  letter-spacing: 0.04em;
  color: #ffd27a;
}
.prc__title {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  line-height: 1.2;
}
.prc__lead {
  margin: 6px 0 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.78);
}
.prc__cta {
  position: relative;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 18px;
  border-radius: 999px;
  font-weight: 700;
  font-size: 14px;
  color: #2a0f2f;
  background: linear-gradient(135deg, #ffe29a, #ffb86b);
}
@media (max-width: 640px) {
  .prc {
    flex-wrap: wrap;
    padding: 16px;
    gap: 12px;
  }
  .prc__covers {
    width: 120px;
    height: 74px;
  }
  .prc__covers img {
    width: 50px;
    height: 72px;
    left: calc(var(--i) * 18px);
  }
  .prc__title {
    font-size: 18px;
  }
  .prc__cta {
    width: 100%;
    justify-content: center;
  }
}
</style>
