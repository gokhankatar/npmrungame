<script setup lang="ts">
/** Özet: "bu oyunda kendine güveniyor musun?" daveti. Oynanabilir quiz yoksa hiçbir şey çizilmez. */
import { quizKind, quizName } from "~/utils/quiz/quizMedia";
import { QUIZ_LENGTH, quizMax } from "~/utils/quiz/quiz";

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const { me, loadMe } = useQuiz();

const open = computed(() => (me.value?.games || []).filter((g) => g.state === "ready" || g.state === "resume"));
const game = computed(() => open.value[0] || null);

/** Yarım kalanda seçtiği zorluğun, yenisinde alabileceği en yüksek puan */
const max = computed(() => quizMax((game.value?.state === "resume" ? game.value.level : game.value?.open.at(-1)) || 2));

const lead = computed(() => {
  const g = game.value;
  if (!g) return "";
  if (g.state === "resume") return en.value ? "Your quiz is waiting where you left off." : "Quizin kaldığın yerde seni bekliyor.";
  if (g.hours) {
    return en.value
      ? `You have ${g.hours} hours in it. How well do you really know it?`
      : `Bu oyunda ${g.hours} saatin var. Kendine güveniyor musun?`;
  }
  if (quizKind(g.appId) !== "game") return en.value ? "Think you remember it well? Prove it." : "İyi hatırladığını düşünüyor musun? Göster.";
  return en.value ? "Think you know this game? Prove it." : "Bu oyunu iyi bildiğini düşünüyor musun? Göster.";
});

onMounted(() => void loadMe().catch(() => {}));
</script>

<template>
  <section v-if="game" class="pqc k-dark" aria-label="Quiz">
    <img v-if="game.header" :src="game.header" alt="" class="pqc__bg" loading="lazy" referrerpolicy="no-referrer" />
    <span class="pqc__shade" aria-hidden="true" />
    <div class="pqc__copy">
      <p class="pqc__eyebrow">
        <v-icon icon="mdi-head-question-outline" size="15" />
        {{ en ? `Quiz worth up to ${max} points` : `${max} puana kadar quiz` }} ·
        {{ QUIZ_LENGTH }} {{ en ? "questions" : "soru" }}
      </p>
      <h2 class="pqc__title">{{ quizName(game, en) }}</h2>
      <p class="pqc__lead">{{ lead }}</p>
    </div>
    <div class="pqc__actions">
      <NuxtLink :to="`/dashboard/quiz/${game.appId}`" class="pqc__btn">
        {{ game.state === "resume" ? (en ? "Continue" : "Devam et") : en ? "Take the quiz" : "Quize başla" }}
        <v-icon icon="mdi-arrow-right" size="18" />
      </NuxtLink>
      <NuxtLink v-if="open.length > 1" to="/dashboard/quiz" class="pqc__all">
        {{ en ? `${open.length - 1} more quizzes` : `${open.length - 1} quiz daha var` }}
      </NuxtLink>
    </div>
  </section>
</template>

<style scoped>
.pqc {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 1.5rem;
  margin: 1.25rem 0;
  padding: 1.2rem 1.35rem;
  border-radius: 1.1rem;
  border: 1px solid rgb(167 139 250 / 0.3);
  background: color-mix(in srgb, #0c1220 var(--dk), #fff);
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
}
.pqc__bg {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.pqc__shade {
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(90deg, rgb(10 13 26 / 0.95) 35%, rgb(10 13 26 / 0.72));
}
.pqc__copy {
  min-width: 0;
}
.pqc__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}
.pqc__title {
  margin: 0.25rem 0 0.15rem;
  font-size: 1.25rem;
  font-weight: 800;
  line-height: 1.2;
  text-wrap: balance;
}
.pqc__lead {
  margin: 0;
  font-size: 0.9rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
.pqc__actions {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  flex: 0 0 auto;
}
.pqc__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 2.75rem;
  padding: 0.5rem 1.2rem;
  border-radius: 999px;
  background: #a78bfa;
  color: #140c2e;
  font-weight: 800;
  font-size: 0.9rem;
  text-decoration: none;
}
.pqc__btn:hover {
  background: #bba6fb;
}
.pqc__all {
  font-size: 0.78rem;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
}
@media (max-width: 600px) {
  .pqc {
    flex-direction: column;
    align-items: stretch;
  }
  .pqc__actions {
    align-items: stretch;
    text-align: center;
  }
}
</style>
