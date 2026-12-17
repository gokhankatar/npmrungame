<script setup lang="ts">
/** Quizler: toplam puan + oynanabilir oyunlar (önce son oynadıkların). */
import { NuxtLink } from "#components";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import QuizCard from "~/components/quiz/QuizCard.vue";
import {
  QUIZ_LENGTH,
  QUIZ_LEVELS,
  QUIZ_LEVEL_NAMES,
  QUIZ_LEVEL_NAMES_EN,
  QUIZ_MAX_POINTS,
  QUIZ_MIX,
  QUIZ_POINTS,
  QUIZ_SECONDS,
} from "~/utils/quiz";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
useSeoMeta({ title: () => (en.value ? "Quizzes | npmrungame" : "Quizler | npmrungame"), robots: "noindex, nofollow" });

const { me, loadMe } = useQuiz();
const loading = ref(true);
const failed = ref(false);

async function load() {
  loading.value = true;
  failed.value = false;
  try {
    await loadMe();
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

const { left } = useQuizCountdown(load);

const isEmpty = computed(() => !!me.value && !me.value.games.length);
/** Boş ekrandaki örnek kartın şıkları (gerçek soru değil, oynanışı anlatır) */
const DEMO = ["A", "B", "C", "D"];
</script>

<template>
  <div class="qz">
    <PanelPageTitle :text="en ? 'Quizzes' : 'Quizler'" />
    <p v-if="!isEmpty" class="qz__lead">
      {{
        en
          ? `${QUIZ_LENGTH} questions, up to ${QUIZ_MAX_POINTS} points. One attempt per game each week; your points count towards badges.`
          : `${QUIZ_LENGTH} soru, en fazla ${QUIZ_MAX_POINTS} puan. Her oyunu haftada bir kez oynayabilirsin, puanların rozet kazandırır.`
      }}
    </p>

    <dl v-if="me?.played" class="qz__stats">
      <div><dt>{{ en ? "Points" : "Puan" }}</dt><dd>{{ me.points }}</dd></div>
      <div><dt>{{ en ? "Quizzes" : "Quiz" }}</dt><dd>{{ me.played }}</dd></div>
      <div><dt>{{ en ? "Flawless" : "Hatasız" }}</dt><dd>{{ me.perfect }}</dd></div>
    </dl>

    <div v-if="loading && !me" class="qz__state">
      <v-progress-circular indeterminate size="28" width="3" />
    </div>
    <div v-else-if="failed && !me" class="qz__state">
      <p>{{ en ? "Quizzes couldn't be loaded." : "Quizler yüklenemedi." }}</p>
      <button type="button" class="qz__retry" @click="load">{{ en ? "Try again" : "Tekrar dene" }}</button>
    </div>
    <section v-else-if="isEmpty" class="qe">
      <div class="qe__text">
        <h2>{{ en ? "How well do you know the games you play?" : "Oynadığın oyunları ne kadar tanıyorsun?" }}</h2>
        <p>
          {{
            en
              ? "We're preparing the first quizzes about the story-rich games played most here. They'll show up on this page as soon as they're ready."
              : "Burada en çok oynanan hikâyeli oyunların ilk quizlerini hazırlıyoruz. Hazır olunca bu sayfada göreceksin."
          }}
        </p>
        <ul class="qe__rules">
          <li>
            <v-icon icon="mdi-timer-outline" size="20" />
            {{ en ? `${QUIZ_LENGTH} questions, ${QUIZ_SECONDS} seconds each` : `${QUIZ_LENGTH} soru, her biri ${QUIZ_SECONDS} saniye` }}
          </li>
          <li>
            <v-icon icon="mdi-star-four-points-outline" size="20" />
            {{ en ? `Up to ${QUIZ_MAX_POINTS} points per quiz` : `Bir quizden en fazla ${QUIZ_MAX_POINTS} puan` }}
          </li>
          <li>
            <v-icon icon="mdi-calendar-week" size="20" />
            {{ en ? "One attempt per game each week" : "Her oyun için haftada bir hak" }}
          </li>
        </ul>
        <div class="qe__actions">
          <NuxtLink to="/dashboard/rozetler" class="qe__btn qe__btn--main">
            {{ en ? "See quiz badges" : "Quiz rozetlerini gör" }}
          </NuxtLink>
        </div>
      </div>

      <div class="qe__demo" aria-hidden="true">
        <div class="qe__card">
          <div class="qe__bar"><span /></div>
          <v-icon icon="mdi-head-question-outline" size="44" class="qe__mark" />
          <div class="qe__line" />
          <div class="qe__line qe__line--short" />
          <div class="qe__opts">
            <div v-for="(o, i) in DEMO" :key="o" class="qe__opt" :class="{ 'qe__opt--ok': i === 1 }">
              <b>{{ o }}</b><i :style="{ width: `${[52, 64, 40, 56][i]}%` }" />
              <v-icon v-if="i === 1" icon="mdi-check" size="18" />
            </div>
          </div>
        </div>
      </div>

      <dl class="qe__levels">
        <div v-for="l in QUIZ_LEVELS" :key="l">
          <dt>{{ (en ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES)[l] }}</dt>
          <dd>
            <strong>{{ QUIZ_POINTS[l] }}</strong> {{ en ? "points" : "puan" }}
            <small>{{ QUIZ_MIX[l] }} {{ en ? "questions" : "soru" }}</small>
          </dd>
        </div>
      </dl>
    </section>

    <ul v-else-if="me" class="qz__grid">
      <li v-for="g in me.games" :key="g.appId">
        <QuizCard :game="g" :left="left" :to="`/dashboard/quiz/${g.appId}`" />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.qz {
  --qe-violet: #a78bfa;
  max-width: 72rem;
  margin: 0 auto;
  padding: 0.35rem 0.25rem 2rem;
}
.qz__lead {
  max-width: 62ch;
  margin: 0.5rem 0 1.25rem;
  color: var(--panel-muted, #94a3b8);
  line-height: 1.5;
}
.qz__stats {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 2rem;
  margin: 0 0 1.25rem;
}
.qz__stats dt {
  font-size: 0.78rem;
  color: var(--panel-muted, #94a3b8);
}
.qz__stats dd {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}
.qz__state {
  display: grid;
  justify-items: center;
  gap: 0.75rem;
  padding: 3.5rem 1rem;
  text-align: center;
  color: var(--panel-muted, #94a3b8);
}
.qz__state p {
  margin: 0;
}
.qz__retry {
  min-height: 2.75rem;
  padding: 0 1.2rem;
  border-radius: 999px;
  border: 1px solid currentColor;
  font-weight: 700;
}
/* ---- Boş ekran ---- */
.qe {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
  align-items: center;
  gap: 2rem 3rem;
  margin-top: 1.25rem;
  padding: 2.5rem;
  border: 1px solid var(--panel-card-border);
  border-radius: 1.4rem;
  background:
    radial-gradient(34rem 22rem at 88% 20%, rgb(139 92 246 / 0.2), transparent 70%),
    var(--panel-card);
}
.qe__text h2 {
  margin: 0;
  max-width: 22ch;
  font-size: clamp(1.5rem, 1.1rem + 1.6vw, 2.2rem);
  font-weight: 800;
  line-height: 1.15;
  text-wrap: balance;
}
.qe__text > p {
  max-width: 46ch;
  margin: 0.9rem 0 1.3rem;
  color: var(--panel-muted);
  line-height: 1.55;
}
.qe__rules {
  display: grid;
  gap: 0.65rem;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 0.94rem;
  font-weight: 600;
}
.qe__rules li {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.qe__rules .v-icon {
  color: var(--qe-violet);
}
.qe__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 1.6rem;
}
.qe__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  padding: 0 1.25rem;
  border: 1px solid var(--panel-card-border);
  border-radius: 999px;
  color: var(--panel-text);
  font-size: 0.92rem;
  font-weight: 700;
  text-decoration: none;
}
.qe__btn:hover,
.qe__btn:focus-visible {
  border-color: var(--qe-violet);
}
.qe__btn--main {
  border-color: transparent;
  background: #7c3aed;
  color: #fff;
}
.qe__btn--main:hover {
  background: #6d28d9;
}

/* Örnek soru kartı: koyu yüzey iki temada da aynı */
.qe__demo {
  display: grid;
  place-items: center;
}
.qe__card {
  width: 100%;
  max-width: 21rem;
  padding: 1.25rem;
  border: 1px solid rgb(167 139 250 / 0.35);
  border-radius: 1.2rem;
  background: #131a2e;
  box-shadow: 0 24px 50px rgb(10 5 35 / 0.45);
  transform: rotate(2.5deg);
}
.qe__bar {
  height: 0.35rem;
  overflow: hidden;
  border-radius: 99px;
  background: rgb(255 255 255 / 0.1);
}
.qe__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #a78bfa;
  transform-origin: left;
  animation: qe-time 10s linear infinite;
}
.qe__mark {
  display: flex;
  margin: 1.1rem auto 0.9rem;
  color: #c4b5fd;
}
.qe__line {
  height: 0.6rem;
  margin: 0 auto 0.5rem;
  width: 82%;
  border-radius: 99px;
  background: rgb(255 255 255 / 0.2);
}
.qe__line--short {
  width: 54%;
}
.qe__opts {
  display: grid;
  gap: 0.5rem;
  margin-top: 1.1rem;
}
.qe__opt {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  height: 2.5rem;
  padding: 0 0.8rem;
  border: 1px solid rgb(255 255 255 / 0.12);
  border-radius: 0.7rem;
  color: #a3b0c4;
  font-size: 0.82rem;
}
.qe__opt i {
  height: 0.45rem;
  border-radius: 99px;
  background: rgb(255 255 255 / 0.16);
}
.qe__opt .v-icon {
  margin-left: auto;
}
.qe__opt--ok {
  border-color: #34d399;
  background: rgb(52 211 153 / 0.14);
  color: #6ee7b7;
}
.qe__opt--ok i {
  background: rgb(110 231 183 / 0.5);
}

.qe__levels {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  margin: 0;
  padding-top: 1.5rem;
  border-top: 1px solid var(--panel-border);
}
.qe__levels > div + div {
  padding-left: 1.25rem;
  border-left: 1px solid var(--panel-border);
}
.qe__levels dt {
  color: var(--panel-muted);
  font-size: 0.82rem;
}
.qe__levels dd {
  margin: 0.1rem 0 0;
  font-size: 0.88rem;
}
.qe__levels strong {
  font-size: 1.35rem;
  font-weight: 800;
}
.qe__levels small {
  display: block;
  color: var(--panel-muted);
  font-size: 0.8rem;
}
@keyframes qe-time {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
@media (prefers-reduced-motion: reduce) {
  .qe__bar span {
    animation: none;
    transform: scaleX(0.6);
  }
}
@media (max-width: 860px) {
  .qe {
    grid-template-columns: minmax(0, 1fr);
    padding: 1.5rem 1.15rem;
  }
  .qe__card {
    max-width: 18rem;
  }
  .qe__btn {
    flex: 1 1 auto;
  }
  .qe__levels > div + div {
    padding-left: 0.8rem;
  }
}

.qz__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
@media (max-width: 600px) {
  .qz__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.7rem;
  }
}
:global(.panel-shell[data-theme="light"] .qz) {
  --qe-violet: #6d28d9;
}
</style>
