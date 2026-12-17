<script setup lang="ts">
/** Keşfet: 5 quiz kartı. Girişliyse quize, değilse kayda (kayıttan sonra aynı quize döner). Quiz yoksa çizilmez. */
import QuizCard from "~/components/quiz/QuizCard.vue";
import { withAuthNext } from "~/utils/authNext";
import type { QuizFeatured, QuizGameCard } from "~/utils/quiz";

const LIMIT = 5;
/** Önce çözebileceği quizler, sonra bitirdikleri */
const ORDER = { resume: 0, ready: 1, done: 2, soon: 3 } as const;

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const { waitForAuth } = useAuthReady();
const { loadMe } = useQuiz();

const guest = ref(true);
const total = ref(0);
const games = ref<QuizGameCard[]>([]);

const linkTo = (path: string) => (guest.value ? withAuthNext("/auth/register", path) : path);

async function load() {
  guest.value = !(await waitForAuth());
  const mine = guest.value ? null : await loadMe().catch(() => null);
  if (mine) {
    total.value = mine.games.length;
    games.value = [...mine.games].sort((a, b) => ORDER[a.state] - ORDER[b.state]).slice(0, LIMIT);
    return;
  }
  const list = await $fetch<QuizFeatured>("/api/quiz/featured").catch(() => null);
  total.value = list?.total || 0;
  games.value = list?.games || [];
}
onMounted(load);

const { left } = useQuizCountdown(load);
</script>

<template>
  <section v-if="games.length" class="dqz" aria-labelledby="disc-quiz">
    <div class="dqz__head">
      <div>
        <h2 id="disc-quiz" class="dqz__title">
          <v-icon icon="mdi-head-question-outline" size="20" />
          {{ en ? "Game quizzes" : "Oyun quizleri" }}
        </h2>
        <p v-if="guest" class="dqz__lead">
          {{ en ? "Sign up for free to play, earn points and badges." : "Çözmek için ücretsiz kayıt ol, puan ve rozet kazan." }}
        </p>
      </div>
      <NuxtLink :to="linkTo('/dashboard/quiz')" class="dqz__all">
        {{ en ? "See all quizzes" : "Tüm quizleri gör" }}
        <span v-if="total > games.length">({{ total }})</span>
        <v-icon icon="mdi-arrow-right" size="17" />
      </NuxtLink>
    </div>
    <ul class="dqz__row">
      <li v-for="g in games" :key="g.appId">
        <QuizCard :game="g" :left="guest ? 0 : left" :to="linkTo(`/dashboard/quiz/${g.appId}`)" />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.dqz {
  margin-top: 2.15rem;
}
.dqz__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem 1rem;
  margin-bottom: 0.95rem;
}
.dqz__title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  font-size: 1.2rem;
  font-weight: 850;
  letter-spacing: -0.03em;
}
.dqz__lead {
  margin: 0.25rem 0 0;
  color: #a3b0c4;
  font-size: 0.88rem;
}
.dqz__all {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 2.75rem;
  padding: 0 1.1rem;
  border: 1px solid rgb(167 139 250 / 0.5);
  border-radius: 999px;
  color: #ddd6fe;
  font-size: 0.88rem;
  font-weight: 700;
  text-decoration: none;
  transition: background-color 0.2s ease;
}
.dqz__all:hover {
  background: rgb(167 139 250 / 0.16);
}
.dqz__row {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.9rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
/* Dar ekran: yana kaydırılır, son kart kenardan görünür */
@media (max-width: 900px) {
  .dqz__row {
    display: flex;
    gap: 0.7rem;
    margin-inline: -1.25rem;
    padding-inline: 1.25rem;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 1.25rem;
    scrollbar-width: none;
  }
  .dqz__row::-webkit-scrollbar {
    display: none;
  }
  .dqz__row > li {
    flex: 0 0 min(42vw, 12rem);
    scroll-snap-align: start;
  }
}
@media (max-width: 600px) {
  .dqz__all {
    width: 100%;
  }
}
</style>
