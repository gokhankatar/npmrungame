<script setup lang="ts">
/** Keşfet: yan yana iki kart (Bana oyun bul + Aktivitelere katıl). Misafir kayda gider, kayıttan sonra aynı sayfaya döner. */
import { withAuthNext } from "~/utils/auth/authNext";
import { newestFirst, type QuizFeatured, type QuizGameCard } from "~/utils/quiz/quiz";
import { QUIZ_KINDS, quizBigPoster, quizKind, quizMediaById, quizName } from "~/utils/quiz/quizMedia";

/** Önce çözebileceği quizler, sonra bitirdikleri */
const ORDER = { resume: 0, ready: 0, done: 1, soon: 2 } as const;
const ART = (id: string) => `https://images.igdb.com/igdb/image/upload/t_720p/${id}.jpg`;

const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const { waitForAuth } = useAuthReady();
const { loadMe } = useQuiz();

const guest = ref(true);
const total = ref(0);
const games = ref<QuizGameCard[]>([]);
const linkTo = (path: string) => (guest.value ? withAuthNext("/auth/register", path) : path);

/** Bir oyun, bir film, bir dizi */
const oneOfEach = (list: QuizGameCard[]) => QUIZ_KINDS.flatMap((k) => list.find((g) => quizKind(g.appId) === k) || []);
const KIND = { game: ["Oyun", "Game"], film: ["Film", "Film"], series: ["Dizi", "Series"] } as const;
/** Kart dikey: önce afiş, yoksa yatay görsel */
const art = (g: QuizGameCard) => quizBigPoster(quizMediaById(g.appId)?.poster || g.poster) || g.header || "";

async function load() {
  guest.value = !(await waitForAuth());
  const mine = guest.value ? null : await loadMe().catch(() => null);
  if (mine) {
    const list = mine.games.filter((g) => g.state !== "soon");
    total.value = list.length;
    list.sort((a, b) => ORDER[a.state] - ORDER[b.state] || newestFirst(a, b));
    games.value = oneOfEach(list);
    return;
  }
  const list = await $fetch<QuizFeatured>("/api/quiz/featured").catch(() => null);
  total.value = list?.total || 0;
  games.value = oneOfEach(list?.games || []);
}
onMounted(load);

const stateText = (g: QuizGameCard) =>
  g.state === "resume" ? (en.value ? "Continue" : "Devam et") : g.state === "done" ? (en.value ? "See result" : "Sonucu gör") : en.value ? "Take the quiz" : "Quize başla";
</script>

<template>
  <section class="dac" :aria-label="en ? 'Activities' : 'Aktiviteler'">
    <article class="dac__card k-dark dac__card--fit">
      <img class="dac__bg" :src="ART('ar3sea')" alt="" loading="lazy" decoding="async" />
      <div class="dac__copy">
        <h2>{{ en ? "Find me a game" : "Bana oyun bul" }}</h2>
        <p>
          {{
            en
              ? "Our advanced algorithm reads your player profile and shows which games are really for you."
              : "Gelişmiş algoritmamız oyuncu profilini okur, hangi oyunun gerçekten sana göre olduğunu gösterir."
          }}
        </p>
      </div>
      <NuxtLink :to="linkTo('/dashboard/ne-oynasam?mod=oner')" class="dac__cta dac__cta--fit">
        <v-icon icon="mdi-auto-fix" size="19" /><span>{{ en ? "Find my game" : "Oyunumu bul" }}</span>
      </NuxtLink>
    </article>

    <article class="dac__card k-dark dac__card--act">
      <img class="dac__bg" :src="ART('ar3n2s')" alt="" loading="lazy" decoding="async" />
      <div class="dac__copy">
        <h2>{{ en ? "Join the activities" : "Aktivitelere katıl" }}</h2>
        <p>
          {{ en ? "Take quizzes on the games, films and series you know, earn points and badges." : "Bildiğin oyunların, filmlerin ve dizilerin quizlerini çöz, puan ve rozet kazan." }}
        </p>
      </div>
      <div class="dac__foot">
        <ul v-if="games.length" class="dac__minis">
          <li v-for="g in games" :key="g.appId">
            <NuxtLink :to="linkTo(`/dashboard/quiz/${g.appId}`)">
              <img :src="art(g)" alt="" loading="lazy" referrerpolicy="no-referrer" />
              <em :data-k="quizKind(g.appId)">{{ KIND[quizKind(g.appId)][en ? 1 : 0] }}</em>
              <span><strong>{{ quizName(g, en) }}</strong><small>{{ stateText(g) }}</small></span>
            </NuxtLink>
          </li>
        </ul>
        <NuxtLink :to="linkTo('/dashboard/quiz')" class="dac__cta dac__cta--act">
          <span>{{ en ? "All quizzes" : "Tüm quizler" }}<template v-if="total > games.length"> ({{ total }})</template></span>
          <v-icon icon="mdi-arrow-right" size="18" />
        </NuxtLink>
      </div>
    </article>
  </section>
</template>

<style scoped>
.dac { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin-top: 2.15rem; }
.dac__card { --c: var(--brand-52); position: relative; display: flex; flex-direction: column; justify-content: space-between; gap: 1.5rem; min-height: 23rem; padding: 1.6rem; border: 1px solid rgb(var(--c) / 0.35); border-radius: 1.4rem; overflow: hidden; isolation: isolate; background: color-mix(in srgb, #0b1120 var(--dk), #fff); transition: border-color 0.2s ease; }
.dac__card--act { --c: 167 139 250; }
.dac__card--act::before { background: linear-gradient(180deg, rgb(7 11 20 / 0.72) 0%, rgb(7 11 20 / 0.25) 45%, rgb(7 11 20 / 0.1) 70%, rgb(7 11 20 / 0.6) 100%); }
.dac__card:hover { border-color: rgb(var(--c) / 0.8); }
.dac__bg { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; object-fit: cover; object-position: 50% 30%; transition: transform 0.8s ease; }
.dac__card--act .dac__bg { object-position: 50% 20%; }
.dac__card:hover .dac__bg { transform: scale(1.05); }
.dac__card::before { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(180deg, rgb(7 11 20 / 0.86) 0%, rgb(7 11 20 / 0.5) 38%, rgb(7 11 20 / 0.25) 58%, rgb(7 11 20 / 0.9) 100%); }
.dac__copy h2 { margin: 0; color: color-mix(in oklab, #fff var(--tn), #0f172a); font-size: 1.6rem; font-weight: 850; letter-spacing: -0.02em; line-height: 1.2; }
.dac__copy p { max-width: 42ch; margin: 0.5rem 0 0; color: color-mix(in oklab, #e2e8f0 var(--tn), #0f172a); font-size: 0.98rem; line-height: 1.55; text-shadow: 0 1px 8px rgb(0 0 0 / calc(0.7 * var(--sh))); }
.dac__cta { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; align-self: flex-start; min-height: 3rem; padding: 0 1.5rem; border-radius: 99px; color: color-mix(in srgb, #04150e var(--gk), #fff); font-weight: 800; text-decoration: none; transition: filter 0.15s ease; }
.dac__cta:hover { filter: brightness(1.12); }
.dac__cta--fit { background: color-mix(in srgb, #34d399 var(--gk), var(--gb)); }
.dac__cta--act { justify-self: start; min-height: 2.4rem; padding: 0 1.1rem; background: #7c3aed; color: #fff; font-size: 0.88rem; }
.dac a:focus-visible { outline: 3px solid rgb(var(--c)); outline-offset: 3px; }
.dac__foot { display: grid; gap: 0.8rem; }
.dac__minis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; margin: 0; padding: 0; list-style: none; }
.dac__minis a { position: relative; display: block; aspect-ratio: 5 / 6; border: 1px solid rgb(var(--ink) / 0.16); border-radius: 0.8rem; overflow: hidden; background: color-mix(in srgb, #0f172a var(--dk), #fff); color: color-mix(in oklab, #fff var(--tn), #0f172a); text-decoration: none; transition: border-color 0.15s ease; }
.dac__minis a:hover { border-color: rgb(var(--c)); }
.dac__minis img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; transition: transform 0.4s ease; }
.dac__minis a:hover img { transform: scale(1.05); }
.dac__minis em { --k: color-mix(in srgb, #34d399 var(--gk), var(--gb)); position: absolute; top: 0.45rem; left: 0.45rem; padding: 0.14rem 0.5rem; border-radius: 99px; background: var(--k); box-shadow: 0 0 12px color-mix(in srgb, var(--k) 65%, transparent); color: #08101a; font-size: 0.68rem; font-style: normal; font-weight: 800; line-height: 1.35; }
.dac__minis em[data-k="film"] { --k: #fbbf24; }
.dac__minis em[data-k="series"] { --k: #f9a8d4; }
.dac__minis span { position: absolute; inset: auto 0 0; display: grid; justify-items: start; gap: 0.3rem; padding: 2rem 0.55rem 0.55rem; background: linear-gradient(180deg, transparent, rgb(5 8 15 / 0.88) 60%); }
.dac__minis strong { overflow: hidden; max-width: 100%; font-size: 0.82rem; font-weight: 700; text-overflow: ellipsis; white-space: nowrap; }
.dac__minis small { padding: 0.12rem 0.5rem; border-radius: 99px; background: #7c3aed; color: #fff; font-size: 0.68rem; font-weight: 700; white-space: nowrap; }
@media (max-width: 860px) {
  .dac { grid-template-columns: minmax(0, 1fr); }
  .dac__card { min-height: 20rem; padding: 1.2rem; }
  .dac__copy h2 { font-size: 1.35rem; }
  .dac__cta--fit { width: 100%; }
  .dac__minis a { aspect-ratio: 2 / 3; }
}
@media (prefers-reduced-motion: reduce) { .dac__bg { transition: none; } .dac__card:hover .dac__bg, .dac__minis a:hover img { transform: none; } }
</style>
