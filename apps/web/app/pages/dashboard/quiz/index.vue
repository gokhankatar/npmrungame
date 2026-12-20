<script setup lang="ts">
/** Quizler: toplam puan + oyun / film / dizi quizleri. Filmler ve diziler kategoriden açılır; bitirilenler altta toplanır. */
import { NuxtLink } from "#components";
import PanelSkeleton from "~/components/panel/PanelSkeleton.vue";
import PanelPageTitle from "~/components/panel/PanelPageTitle.vue";
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import QuizCard from "~/components/quiz/QuizCard.vue";
import QuizCategoryCard from "~/components/quiz/QuizCategoryCard.vue";
import store from "~/store/store";
import { BADGE_BY_ID } from "~/utils/badges/badges";
import { isChannelOwner } from "~/utils/games/channelOwnerGames";
import {
  QUIZ_LENGTH,
  QUIZ_LEVELS,
  QUIZ_LEVEL_NAMES,
  QUIZ_LEVEL_NAMES_EN,
  QUIZ_POINTS,
  QUIZ_SECONDS,
  newestFirst,
  quizMax,
  type QuizGameCard,
} from "~/utils/quiz/quiz";
import { mediaCards, QUIZ_CATEGORIES, quizKind, type QuizKind } from "~/utils/quiz/quizMedia";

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

const _store = store();
const isOwner = computed(() => isChannelOwner(_store.user?.uid));

/** Quiz rozetleri: sıradaki kademe ve ona kalan */
const goals = computed(() => {
  const m = me.value;
  if (!m) return [];
  return ([["quiz_played", m.played], ["quiz_master", m.points], ["quiz_perfect", m.perfect]] as const).flatMap(([id, value]) => {
    const b = BADGE_BY_ID[id];
    if (!b) return [];
    const t = b.tiers.filter((x) => value >= x).length;
    const goal = b.tiers[t] ?? b.tiers.at(-1)!;
    return [{
      id,
      t,
      name: en.value ? b.nameEn : b.name,
      desc: (en.value ? b.descEn : b.desc).replace("{n}", String(goal)),
      done: t === b.tiers.length,
      value: Math.min(value, goal),
      goal,
    }];
  });
});

/* ---- tür ve kategori adreste durur: quizden dönünce aynı yer açılır ---- */
const route = useRoute();
const router = useRouter();
const TUR: Record<string, QuizKind> = { film: "film", dizi: "series" };
const kind = computed<QuizKind>(() => TUR[String(route.query.tur || "")] || "game");
const KINDS = computed(() => [
  { key: "game" as const, tur: undefined, icon: "mdi-controller-classic", label: en.value ? "Games" : "Oyunlar" },
  { key: "film" as const, tur: "film", icon: "mdi-movie-open", label: en.value ? "Films" : "Filmler" },
  { key: "series" as const, tur: "dizi", icon: "mdi-television-classic", label: en.value ? "Series" : "Diziler" },
]);
const setKind = (tur?: string) => router.replace({ query: tur ? { tur } : {} });

type Card = QuizGameCard & { cat?: string; made?: boolean };
const cards = computed<Card[]>(() => {
  const mine = (me.value?.games || []) as QuizGameCard[];
  return kind.value === "game" ? mine.filter((g) => quizKind(g.appId) === "game") : mediaCards(kind.value, mine);
});
const categories = computed(() =>
  kind.value === "game"
    ? []
    : QUIZ_CATEGORIES[kind.value]
        .map((c) => {
          const list = cards.value.filter((g) => g.cat === c.key);
          return { c, total: list.length, ready: list.filter((g) => g.state === "ready" || g.state === "resume").length, posters: list.map((g) => g.poster).filter(Boolean).slice(0, 3) };
        })
        .filter((x) => x.total)
);
const category = computed(() => categories.value.find((x) => x.c.key === route.query.kategori)?.c || null);
const inView = computed(() => (category.value ? cards.value.filter((g) => g.cat === category.value!.key) : cards.value));
const ORDER = { resume: 0, ready: 0, soon: 1, done: 2 } as const;
/** Çözülebilenler önce, kendi içinde en son üretilen başta (yarım kalan da sırasında durur) */
const open = computed(() => inView.value.filter((g) => g.state !== "done").sort((a, b) => ORDER[a.state] - ORDER[b.state] || newestFirst(a, b)));
const done = computed(() => inView.value.filter((g) => g.state === "done"));
const showDone = ref(false);

const isEmpty = computed(() => !!me.value && kind.value === "game" && !cards.value.length);
/** Boş ekrandaki örnek kartın şıkları (gerçek soru değil, oynanışı anlatır) */
const DEMO = ["A", "B", "C", "D"];
</script>

<template>
  <div class="qz">
    <PanelPageTitle v-if="!me" :text="en ? 'Quizzes' : 'Quizler'" />
    <header v-else class="qh">
      <div class="qh__top">
        <div class="qh__text">
          <PanelPageTitle :text="en ? 'Quizzes' : 'Quizler'" />
          <p>
            {{
              en
                ? "How well do you know your games, films and series? Take each quiz on easy, medium and hard once a week; your points count towards badges and your rank."
                : "Oyunları, filmleri ve dizileri ne kadar biliyorsun? Her quizi haftada bir kez kolay, orta ve zor çöz; puanların rozetine ve sıralamana yansısın."
            }}
          </p>
          <NuxtLink v-if="isOwner" to="/dashboard/quiz-sorulari" class="qh__admin">
            <v-icon icon="mdi-cog-outline" size="17" /> {{ en ? "Manage quizzes" : "Quizleri yönet" }}
          </NuxtLink>
        </div>
        <p class="qh__score"><strong>{{ me.points }}</strong> {{ en ? "quiz points" : "quiz puanı" }}</p>
      </div>
      <ul class="qh__goals">
        <li v-for="g in goals" :key="g.id">
          <NuxtLink to="/dashboard/rozetler" class="qh__goal">
            <BadgeMedal :id="g.id" :t="g.t" :size="44" />
            <span class="qh__goal-text">
              <strong>{{ g.name }}</strong>
              <small>{{ g.desc }}</small>
              <span class="qh__bar" aria-hidden="true"><span :style="{ width: `${(g.value / g.goal) * 100}%` }" /></span>
            </span>
            <b>{{ g.done ? (en ? "Done" : "Tamam") : `${g.value}/${g.goal}` }}</b>
          </NuxtLink>
        </li>
      </ul>
    </header>

    <div v-if="me" class="qk" role="group" :aria-label="en ? 'Quiz type' : 'Quiz türü'">
      <button v-for="k in KINDS" :key="k.key" type="button" :aria-pressed="kind === k.key" @click="setKind(k.tur)">
        <v-icon :icon="k.icon" size="22" /> {{ k.label }}
      </button>
    </div>

    <PanelSkeleton v-if="loading && !me" :variant="kind !== 'game' && !category ? 'quiz-cats' : 'quiz'" />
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
            {{ en ? `Up to ${quizMax(3)} points per quiz` : `Bir quizden en fazla ${quizMax(3)} puan` }}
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
            <strong>{{ quizMax(l) }}</strong> {{ en ? "points" : "puan" }}
            <small>{{ en ? `${QUIZ_POINTS[l]} per correct answer` : `doğru başına ${QUIZ_POINTS[l]}` }}</small>
          </dd>
        </div>
      </dl>
    </section>

    <template v-else-if="me">
      <ul v-if="kind !== 'game' && !category" class="qz__cats">
        <li v-for="x in categories" :key="x.c.key">
          <QuizCategoryCard :category="x.c" :posters="x.posters" :total="x.total" :ready="x.ready" :to="{ query: { tur: route.query.tur, kategori: x.c.key } }" />
        </li>
      </ul>
      <template v-else>
        <div v-if="category" class="qz__cathead" :style="{ '--c': category.tone }">
          <NuxtLink :to="{ query: { tur: route.query.tur } }" class="qz__back"><v-icon icon="mdi-arrow-left" size="18" /> {{ en ? "All categories" : "Tüm kategoriler" }}</NuxtLink>
          <h2><v-icon :icon="category.icon" size="26" /> {{ en ? category.nameEn : category.name }}</h2>
        </div>
        <ul v-if="open.length" class="qz__grid">
          <li v-for="g in open" :key="g.appId">
            <QuizCard :game="g" :left="left" :upcoming="g.made === false" :to="`/dashboard/quiz/${g.appId}`" />
          </li>
        </ul>
        <p v-else class="qz__alldone">
          <v-icon icon="mdi-check-decagram" size="26" />
          {{ en ? "You've finished every quiz here this week. They reopen on Monday." : "Buradaki tüm quizleri bu haftalık bitirdin. Pazartesi yeniden açılır." }}
        </p>
      </template>

      <section v-if="done.length" class="qz__done">
        <button type="button" :aria-expanded="showDone" aria-controls="quiz-done" @click="showDone = !showDone">
          <v-icon icon="mdi-check-decagram" size="24" />
          <span><strong>{{ en ? "Completed quizzes" : "Tamamladığın quizler" }}</strong><small>{{ en ? "Reopen on Monday" : "Pazartesi yeniden açılır" }}</small></span>
          <b>{{ done.length }}</b>
          <v-icon icon="mdi-chevron-down" size="24" class="qz__chev" />
        </button>
        <div id="quiz-done" class="qz__fold" :class="{ open: showDone }" :inert="!showDone">
          <div>
            <ul class="qz__grid">
              <li v-for="g in done" :key="g.appId"><QuizCard :game="g" :to="`/dashboard/quiz/${g.appId}`" /></li>
            </ul>
          </div>
        </div>
      </section>
      <p v-if="kind === 'series'" class="qz__credit">{{ en ? "Series artwork:" : "Dizi görselleri:" }} <a href="https://www.tvmaze.com" target="_blank" rel="noopener noreferrer">TVmaze</a> (CC BY-SA)</p>
    </template>
  </div>
</template>

<style scoped>
.qz {
  --qe-violet: #a78bfa;
  max-width: max(72rem * var(--wide-k, 1), var(--wide-min, 0px));
  margin: 0 auto;
  padding: 0.35rem 0.25rem 2rem;
}
/* ---- Üst bölüm: koyu yüzey iki temada da aynı ---- */
.qh {
  --panel-accent: #69f0ae;
  margin-bottom: 1.25rem;
  padding: 1.6rem 1.75rem 1.4rem;
  border: 1px solid rgb(167 139 250 / 0.28);
  border-radius: 1.4rem;
  background:
    radial-gradient(38rem 20rem at 92% 0%, rgb(124 58 237 / 0.38), transparent 70%),
    color-mix(in srgb, #0c1122 var(--dk), #fff);
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
}
.qh__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem 2rem;
}
.qh__text p {
  max-width: 52ch;
  margin: 0.5rem 0 0;
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  line-height: 1.5;
}
.qh__admin {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.6rem;
  margin-top: 0.8rem;
  padding: 0 1rem;
  border: 1px solid rgb(var(--ink) / 0.2);
  border-radius: 99px;
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  font-size: 0.86rem;
  font-weight: 700;
  text-decoration: none;
}
.qh__admin:hover {
  border-color: #a78bfa;
}
.qh__score {
  flex-shrink: 0;
  margin: 0;
  text-align: right;
  color: color-mix(in oklab, #ddd6fe var(--ck), #635494);
  font-size: 0.9rem;
  font-weight: 600;
}
.qh__score strong {
  display: block;
  color: color-mix(in oklab, #fff var(--tn), #0f172a);
  font-size: clamp(2.6rem, 2rem + 2.4vw, 3.8rem);
  font-weight: 900;
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.qh__goals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.7rem;
  margin: 1.4rem 0 0;
  padding: 0;
  list-style: none;
}
.qh__goal {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  height: 100%;
  padding: 0.75rem 0.9rem;
  border-radius: 1rem;
  background: rgb(var(--ink) / 0.06);
  color: color-mix(in oklab, #f8fafc var(--tn), #0f172a);
  text-decoration: none;
  transition: background-color 0.2s ease;
}
.qh__goal:hover {
  background: rgb(var(--ink) / 0.11);
}
.qh__goal-text {
  display: grid;
  flex: 1;
  min-width: 0;
  line-height: 1.3;
}
.qh__goal small {
  color: color-mix(in oklab, #cbd5e1 var(--tn), #0f172a);
  font-size: 0.8rem;
}
.qh__goal b {
  align-self: flex-start;
  color: color-mix(in oklab, #ddd6fe var(--ck), #635494);
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
}
.qh__bar {
  height: 0.35rem;
  margin-top: 0.45rem;
  overflow: hidden;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.14);
}
.qh__bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #a78bfa;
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
  background: color-mix(in srgb, #131a2e var(--dk), #fff);
  box-shadow: 0 24px 50px rgb(10 5 35 / calc(0.45 * var(--sh)));
  transform: rotate(2.5deg);
}
.qe__bar {
  height: 0.35rem;
  overflow: hidden;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.1);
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
  color: color-mix(in oklab, #c4b5fd var(--ck), #64519c);
}
.qe__line {
  height: 0.6rem;
  margin: 0 auto 0.5rem;
  width: 82%;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.2);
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
  border: 1px solid rgb(var(--ink) / 0.12);
  border-radius: 0.7rem;
  color: color-mix(in oklab, #a3b0c4 var(--tk), #0b1220);
  font-size: 0.82rem;
}
.qe__opt i {
  height: 0.45rem;
  border-radius: 99px;
  background: rgb(var(--ink) / 0.16);
}
.qe__opt .v-icon {
  margin-left: auto;
}
.qe__opt--ok {
  border-color: #34d399;
  background: rgb(52 211 153 / 0.14);
  color: color-mix(in oklab, #6ee7b7 var(--ck), #0d7252);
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

/* ---- Oyun / film / dizi geçişi ---- */
.qk { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.35rem; margin-bottom: 1.25rem; padding: 0.35rem; border: 1px solid var(--panel-card-border); border-radius: 1.1rem; background: var(--panel-card); }
.qk button { display: flex; align-items: center; justify-content: center; gap: 0.6rem; min-height: 3.1rem; border-radius: 0.8rem; color: var(--panel-muted, #94a3b8); font-weight: 800; transition: background 0.2s ease, color 0.2s ease; }
.qk button[aria-pressed="false"]:hover { background: rgb(167 139 250 / 0.12); color: var(--panel-text); }
.qk button[aria-pressed="true"] { background: #7c3aed; color: #fff; }
.qk button:focus-visible, .qz__done > button:focus-visible { outline: 2px solid #a78bfa; outline-offset: 2px; }
.qz__cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 20rem), 1fr)); gap: 1rem; margin: 0; padding: 0; list-style: none; }
.qz__cathead { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem 1rem; margin-bottom: 1rem; }
.qz__cathead h2 { display: flex; align-items: center; gap: 0.6rem; order: -1; margin: 0; font-size: 1.35rem; font-weight: 800; }
.qz__cathead h2 .v-icon { color: rgb(var(--c)); }
.qz__back { display: inline-flex; align-items: center; gap: 0.4rem; min-height: 2.75rem; color: var(--panel-muted, #94a3b8); font-weight: 700; text-decoration: none; }
.qz__back:hover { color: var(--panel-text); }
.qz__alldone { display: flex; align-items: center; justify-content: center; gap: 0.7rem; margin: 0; padding: 2.2rem 1rem; border: 1px solid var(--panel-card-border); border-radius: 1.1rem; background: var(--panel-card); font-weight: 600; }
.qz__alldone .v-icon { color: color-mix(in oklab, #10b981 var(--ck), #06724e); }
/* ---- Tamamlananlar ---- */
.qz__done { margin-top: 1.5rem; border: 1px solid var(--panel-card-border); border-radius: 1.1rem; background: var(--panel-card); }
.qz__done > button { display: flex; align-items: center; gap: 0.9rem; width: 100%; min-height: 4rem; padding: 0.6rem 1.1rem; border-radius: 1.1rem; text-align: left; }
.qz__done > button > .v-icon:first-child { color: color-mix(in oklab, #10b981 var(--ck), #06724e); }
.qz__done > button span { display: grid; flex: 1; line-height: 1.35; }
.qz__done > button small { color: var(--panel-muted, #94a3b8); font-size: 0.84rem; }
.qz__done > button b { min-width: 2rem; padding: 0.15rem 0.6rem; border-radius: 99px; background: rgb(16 185 129 / 0.16); text-align: center; font-variant-numeric: tabular-nums; }
.qz__chev { transition: transform 0.25s ease; }
.qz__done > button[aria-expanded="true"] .qz__chev { transform: rotate(180deg); }
.qz__fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.3s ease; }
.qz__fold.open { grid-template-rows: 1fr; }
.qz__fold > div { min-height: 0; overflow: hidden; }
.qz__fold .qz__grid { padding: 0.4rem 1.1rem 1.1rem; }
.qz__credit { margin: 1.5rem 0 0; color: var(--panel-muted, #94a3b8); font-size: 0.8rem; }
.qz__credit a { color: inherit; text-decoration: underline; }
@media (prefers-reduced-motion: reduce) { .qz__fold, .qz__chev { transition: none; } }

.qz__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
/* Dar ekran: hedefler yana kaydırılır, quizler aşağı itilmez */
@media (max-width: 860px) {
  .qh__goals {
    display: flex;
    margin-inline: -1rem;
    padding-inline: 1rem;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 1rem;
    scrollbar-width: none;
  }
  .qh__goals::-webkit-scrollbar {
    display: none;
  }
  .qh__goals > li {
    flex: 0 0 min(80%, 19rem);
    scroll-snap-align: start;
  }
}
@media (max-width: 600px) {
  .qh {
    padding: 1.2rem 1rem 1rem;
  }
  .qh__top {
    flex-direction: column;
  }
  .qh__score {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    text-align: left;
  }
  .qz__cats { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.7rem; }
  .qz__cats li:first-child:nth-last-child(odd) { grid-column: 1 / -1; }
  .qk button { gap: 0.4rem; font-size: 0.9rem; }
  .qz__fold .qz__grid { padding-inline: 0.7rem; }
  .qz__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.7rem;
  }
}
:global(.panel-shell[data-theme="light"] .qz) {
  --qe-violet: #6d28d9;
}
</style>
