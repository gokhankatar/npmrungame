<script setup lang="ts">
/**
 * Quiz oynama. Doğru cevap ve puan sunucudan gelir; süre ilk gösterimde sunucuda başlar,
 * buradaki sayaç yalnızca göstergedir.
 */
import BadgeMedal from "~/components/badges/BadgeMedal.vue";
import { BADGE_BY_ID } from "~/utils/badges";
import {
  QUIZ_LENGTH,
  QUIZ_LEVEL_NAMES,
  QUIZ_LEVEL_NAMES_EN,
  QUIZ_MAX_POINTS,
  QUIZ_SECONDS,
  type QuizAnswerReply,
  type QuizProgress,
  type QuizQuestionView,
} from "~/utils/quiz";

definePageMeta({ layout: "panel", ssr: false, middleware: "auth" });

const route = useRoute();
const appId = computed(() => Number(route.params.appId));
const { locale } = useAppLocale();
const en = computed(() => locale.value === "en");
const { me, loadMe, quizFetch } = useQuiz();

const phase = ref<"loading" | "intro" | "question" | "result" | "error">("loading");
const busy = ref(false);
const errorText = ref("");
const progress = ref<QuizProgress | null>(null);
const question = ref<QuizQuestionView | null>(null);
const reply = ref<QuizAnswerReply | null>(null);
const picked = ref<number | null>(null);
const leftMs = ref(0);
let deadline = 0;
let timer: ReturnType<typeof setInterval> | null = null;

const game = computed(() => me.value?.games.find((g) => g.appId === appId.value) || null);
const name = computed(() => progress.value?.name || game.value?.name || "Quiz");
const header = computed(() => progress.value?.header || game.value?.header || "");
const result = computed(() => progress.value?.result || null);
const levelName = computed(() =>
  question.value ? (en.value ? QUIZ_LEVEL_NAMES_EN : QUIZ_LEVEL_NAMES)[question.value.level] : ""
);
useSeoMeta({ title: () => `${name.value} quiz | npmrungame`, robots: "noindex, nofollow" });

const verdict = computed(() => {
  const c = result.value?.correct ?? 0;
  if (c === QUIZ_LENGTH) return en.value ? "Flawless!" : "Kusursuz!";
  if (c >= 7) return en.value ? "You really know this game" : "Bu oyunu gerçekten biliyorsun";
  if (c >= 4) return en.value ? "Not bad at all" : "Hiç fena değil";
  return en.value ? "This one was tough" : "Bu seferki zorladı";
});

function showError(e: unknown) {
  const code = quizErrorCode(e);
  const t: Record<string, [string, string]> = {
    no_new_questions: ["Bu oyunda çözmediğin yeterli soru kalmadı. Yeni sorular eklenince tekrar gel.", "You've answered everything we have for this game. Come back when new questions arrive."],
    no_quiz: ["Bu oyunun quizi henüz yok.", "There is no quiz for this game yet."],
  };
  errorText.value = (t[code] || ["Bağlantıda bir sorun oldu. Quizin kayıtlı, kaldığın yerden devam edebilirsin.", "Something went wrong. Your quiz is saved and you can pick up where you left off."])[en.value ? 1 : 0];
  phase.value = "error";
}

function stopTimer() {
  if (timer) clearInterval(timer);
  timer = null;
}

function tick() {
  leftMs.value = Math.max(0, deadline - Date.now());
  if (!leftMs.value) void answer(null);
}

async function showNext() {
  const p = progress.value;
  if (!p) return;
  if (p.result) {
    phase.value = "result";
    void loadMe().catch(() => {});
    return;
  }
  // Son cevap kaydedildi ama sonuç yazılamadıysa başlat ucu tamamlar
  if (p.index >= p.total) return begin();
  const q = await quizFetch<QuizQuestionView>("/api/quiz/next", { attemptId: p.attemptId });
  reply.value = null;
  picked.value = null;
  question.value = q;
  phase.value = "question";
  deadline = Date.now() + q.remainingMs;
  leftMs.value = q.remainingMs;
  stopTimer();
  timer = setInterval(tick, 100);
}

async function guarded(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  try {
    await fn();
  } catch (e) {
    stopTimer();
    showError(e);
  } finally {
    busy.value = false;
  }
}

async function begin() {
  progress.value = await quizFetch<QuizProgress>("/api/quiz/start", { appId: appId.value });
  if (progress.value.index >= progress.value.total && !progress.value.result) throw new Error("result_missing");
  await showNext();
}
const start = () => guarded(begin);
const next = () => guarded(showNext);

const answer = (choice: number | null) =>
  guarded(async () => {
    const p = progress.value;
    const q = question.value;
    if (!p || !q || reply.value) return;
    stopTimer();
    picked.value = choice;
    const r = await quizFetch<QuizAnswerReply>("/api/quiz/answer", { attemptId: p.attemptId, index: q.index, choice });
    reply.value = r;
    progress.value = r.progress;
  });

onMounted(async () => {
  try {
    await loadMe();
  } catch (e) {
    return showError(e);
  }
  if (!game.value) return showError({ statusMessage: "no_quiz" });
  if (game.value.state === "soon") return showError({ statusMessage: "no_new_questions" });
  if (game.value.state === "done") return start();
  phase.value = "intro";
});
onBeforeUnmount(stopTimer);
</script>

<template>
  <div class="qp">
    <NuxtLink to="/dashboard/quiz" class="qp__back">
      <v-icon icon="mdi-arrow-left" size="18" /> {{ en ? "All quizzes" : "Tüm quizler" }}
    </NuxtLink>

    <div class="qp__card">
      <div class="qp__banner" :class="{ 'qp__banner--slim': phase === 'question' }">
        <img v-if="header" :src="header" alt="" referrerpolicy="no-referrer" />
        <h1>{{ name }}</h1>
      </div>

      <div v-if="phase === 'loading'" class="qp__center"><v-progress-circular indeterminate size="30" width="3" /></div>

      <div v-else-if="phase === 'error'" class="qp__center">
        <p role="alert">{{ errorText }}</p>
        <button v-if="progress" type="button" class="qp__btn" :disabled="busy" @click="start">{{ en ? "Continue" : "Devam et" }}</button>
        <NuxtLink v-else to="/dashboard/quiz" class="qp__btn">{{ en ? "Other quizzes" : "Diğer quizlere bak" }}</NuxtLink>
      </div>

      <div v-else-if="phase === 'intro'" class="qp__pad">
        <p class="qp__pitch">
          <template v-if="game?.hours">{{ en ? `You have ${game.hours} hours in this game. Let's see what stuck.` : `Bu oyunda ${game.hours} saatin var. Bakalım aklında ne kalmış.` }}</template>
          <template v-else>{{ en ? "How well do you know this game?" : "Bu oyunu ne kadar iyi biliyorsun?" }}</template>
        </p>
        <ul class="qp__rules">
          <li><v-icon icon="mdi-star-outline" size="18" /> {{ en ? `${QUIZ_LENGTH} questions, up to ${QUIZ_MAX_POINTS} points` : `${QUIZ_LENGTH} soru, en fazla ${QUIZ_MAX_POINTS} puan` }}</li>
          <li><v-icon icon="mdi-timer-outline" size="18" /> {{ en ? `${QUIZ_SECONDS} seconds per question; leaving the page doesn't stop the clock` : `Soru başına ${QUIZ_SECONDS} saniye; sayfadan çıkmak süreyi durdurmaz` }}</li>
          <li><v-icon icon="mdi-calendar-week" size="18" /> {{ en ? "One attempt per week" : "Haftada tek deneme hakkın var" }}</li>
          <li><v-icon icon="mdi-eye-off-outline" size="18" /> {{ en ? "May contain story spoilers" : "Hikâyeden spoiler içerebilir" }}</li>
        </ul>
        <button type="button" class="qp__btn" :disabled="busy" @click="start">
          {{ game?.state === "resume" ? (en ? "Continue" : "Devam et") : en ? "I'm ready" : "Hazırım, başla" }}
        </button>
      </div>

      <div v-else-if="phase === 'question' && question" class="qp__pad">
        <div class="qp__meta">
          <span>{{ en ? "Question" : "Soru" }} {{ question.index + 1 }}/{{ progress?.total }}</span>
          <span>{{ levelName }} · {{ question.points }} {{ en ? "points" : "puan" }}</span>
          <strong :class="{ 'qp__time--low': leftMs < 5000 && !reply }">{{ Math.ceil(leftMs / 1000) }} {{ en ? "s" : "sn" }}</strong>
        </div>
        <div class="qp__bar" aria-hidden="true">
          <span :class="{ 'qp__bar--low': leftMs < 5000 }" :style="{ transform: `scaleX(${leftMs / (QUIZ_SECONDS * 1000)})` }" />
        </div>

        <h2 class="qp__q">{{ question.text }}</h2>
        <div class="qp__opts">
          <button
            v-for="(o, i) in question.options"
            :key="`${question.index}-${i}`"
            type="button"
            class="qp__opt"
            :class="{
              'qp__opt--ok': reply && i === reply.correctIndex,
              'qp__opt--bad': reply && i === picked && !reply.correct,
              'qp__opt--wait': !reply && i === picked,
            }"
            :disabled="busy || !!reply"
            @click="answer(i)"
          >
            <span class="qp__letter">{{ "ABCD"[i] }}</span>
            <span>{{ o }}</span>
            <v-icon v-if="reply && i === reply.correctIndex" icon="mdi-check-circle" size="20" class="qp__mark" />
            <v-icon v-else-if="reply && i === picked" icon="mdi-close-circle" size="20" class="qp__mark" />
          </button>
        </div>

        <div class="qp__foot" aria-live="polite">
          <template v-if="reply">
            <p>
              <strong v-if="reply.correct">{{ en ? "Correct" : "Doğru" }}, +{{ reply.gained }} {{ en ? "points" : "puan" }}</strong>
              <strong v-else-if="picked === null || reply.timedOut">{{ en ? "Time's up" : "Süre doldu" }}</strong>
              <strong v-else>{{ en ? "Not this time" : "Bu sefer olmadı" }}</strong>
              <a :href="reply.source.url" target="_blank" rel="noopener noreferrer">{{ en ? "Source" : "Kaynak" }}: {{ reply.source.title }}</a>
            </p>
            <button type="button" class="qp__btn" :disabled="busy" @click="next">
              {{ progress && progress.index >= progress.total ? (en ? "See result" : "Sonucu gör") : en ? "Next question" : "Sonraki soru" }}
            </button>
          </template>
        </div>
      </div>

      <div v-else-if="phase === 'result' && result" class="qp__pad qp__result">
        <p class="qp__score"><strong>{{ result.points }}</strong> / {{ QUIZ_MAX_POINTS }} {{ en ? "points" : "puan" }}</p>
        <h2>{{ verdict }}</h2>
        <p class="qp__sub">{{ en ? `${result.correct} of ${result.total} correct` : `${result.total} sorudan ${result.correct} doğru` }}</p>
        <ol class="qp__marks">
          <li v-for="(ok, i) in result.marks" :key="i" :class="{ 'qp__marks--ok': ok }">
            <v-icon :icon="ok ? 'mdi-check' : 'mdi-close'" size="16" />
            <span class="sr-only">{{ i + 1 }}: {{ ok ? (en ? "correct" : "doğru") : en ? "wrong" : "yanlış" }}</span>
          </li>
        </ol>
        <div v-if="result.gained.length" class="qp__badges">
          <NuxtLink v-for="b in result.gained" :key="b.id" to="/dashboard/rozetler">
            <BadgeMedal :id="b.id" :t="b.t" :size="34" />
            {{ en ? "New badge" : "Yeni rozet" }}: {{ en ? BADGE_BY_ID[b.id]?.nameEn : BADGE_BY_ID[b.id]?.name }}
          </NuxtLink>
        </div>
        <NuxtLink to="/dashboard/quiz" class="qp__btn">{{ en ? "Other quizzes" : "Diğer quizlere bak" }}</NuxtLink>
        <p class="qp__src">
          {{ en ? "Questions were prepared from:" : "Soruların kaynağı:" }}
          <template v-for="(s, i) in result.sources" :key="s.url"><template v-if="i">, </template><a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.title }}</a></template>.
          {{ en ? "Wikipedia text is licensed under" : "Wikipedia metinlerinin lisansı:" }}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.tr" target="_blank" rel="noopener noreferrer">CC BY-SA 4.0</a>.
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.qp {
  max-width: 44rem;
  margin: 0 auto;
  padding: 0.35rem 0 2rem;
}
.qp__back {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-height: 2.75rem;
  color: var(--panel-muted, #94a3b8);
  font-size: 0.88rem;
  text-decoration: none;
}
.qp__card {
  overflow: hidden;
  border-radius: 1.1rem;
  border: 1px solid rgb(255 255 255 / 0.09);
  background: #0f1626;
  color: #f8fafc;
}
.qp__banner {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 11rem;
  padding: 1rem 1.4rem;
  background: #1a2338;
  transition: min-height 0.25s ease;
}
.qp__banner--slim {
  min-height: 4.5rem;
}
.qp__banner img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.qp__banner::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgb(15 22 38 / 0.35), #0f1626);
}
.qp__banner h1 {
  position: relative;
  z-index: 1;
  margin: 0;
  font-size: 1.4rem;
  font-weight: 800;
}
.qp__center {
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: 3rem 1.4rem;
  text-align: center;
}
.qp__center p {
  max-width: 46ch;
  margin: 0;
}
.qp__pad {
  padding: 1.2rem 1.4rem 1.5rem;
}
.qp__pitch {
  margin: 0 0 1rem;
  font-size: 1.05rem;
}
.qp__rules {
  display: grid;
  gap: 0.6rem;
  margin: 0 0 1.5rem;
  padding: 0;
  list-style: none;
  color: #cbd5e1;
}
.qp__rules li {
  display: flex;
  gap: 0.55rem;
}
.qp__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.85rem;
  padding: 0.5rem 1.4rem;
  border-radius: 999px;
  background: #a78bfa;
  color: #140c2e;
  font-weight: 800;
  text-decoration: none;
}
.qp__btn:hover:not(:disabled) {
  background: #bba6fb;
}
.qp__btn:disabled {
  opacity: 0.6;
}
.qp__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  font-size: 0.85rem;
  color: #a3b0c4;
}
.qp__meta strong {
  margin-left: auto;
  color: #f8fafc;
  font-variant-numeric: tabular-nums;
}
.qp__meta .qp__time--low {
  color: #fca5a5;
}
.qp__bar {
  height: 4px;
  margin: 0.6rem 0 1.3rem;
  overflow: hidden;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.1);
}
.qp__bar span {
  display: block;
  height: 100%;
  background: #a78bfa;
  transform-origin: left;
}
.qp__bar .qp__bar--low {
  background: #f87171;
}
.qp__q {
  margin: 0 0 1.2rem;
  font-size: 1.2rem;
  font-weight: 700;
  line-height: 1.4;
  text-wrap: pretty;
}
.qp__opts {
  display: grid;
  gap: 0.6rem;
}
.qp__opt {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  min-height: 3.1rem;
  padding: 0.6rem 0.85rem;
  border-radius: 0.8rem;
  border: 1px solid rgb(255 255 255 / 0.14);
  background: rgb(255 255 255 / 0.03);
  color: inherit;
  text-align: left;
  overflow-wrap: anywhere;
}
.qp__opt:hover:not(:disabled) {
  border-color: #a78bfa;
  background: rgb(167 139 250 / 0.1);
}
.qp__opt:focus-visible,
.qp__btn:focus-visible {
  outline: 2px solid #c4b5fd;
  outline-offset: 2px;
}
.qp__opt--wait {
  border-color: #a78bfa;
}
.qp__opt--ok {
  border-color: #34d399;
  background: rgb(52 211 153 / 0.14);
}
.qp__opt--bad {
  border-color: #f87171;
  background: rgb(248 113 113 / 0.12);
}
.qp__letter {
  flex: 0 0 auto;
  width: 1.2rem;
  font-weight: 800;
  color: #a3b0c4;
}
.qp__mark {
  margin-left: auto;
}
.qp__opt--ok .qp__mark {
  color: #34d399;
}
.qp__opt--bad .qp__mark {
  color: #f87171;
}
.qp__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: 4.6rem;
  padding-top: 1rem;
}
.qp__foot p {
  display: grid;
  gap: 0.15rem;
  margin: 0;
}
.qp__foot a,
.qp__src a {
  color: #a3b0c4;
  font-size: 0.8rem;
}
.qp__result {
  display: grid;
  justify-items: center;
  text-align: center;
}
.qp__score {
  margin: 0;
  color: #a3b0c4;
}
.qp__score strong {
  font-size: 3.2rem;
  font-weight: 900;
  line-height: 1;
  color: #c4b5fd;
  font-variant-numeric: tabular-nums;
}
.qp__result h2 {
  margin: 0.6rem 0 0.1rem;
  font-size: 1.3rem;
  font-weight: 800;
}
.qp__sub {
  margin: 0;
  color: #cbd5e1;
}
.qp__marks {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem;
  margin: 1.1rem 0 1.4rem;
  padding: 0;
  list-style: none;
}
.qp__marks li {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border-radius: 0.5rem;
  background: rgb(248 113 113 / 0.18);
  color: #fca5a5;
}
.qp__marks .qp__marks--ok {
  background: rgb(52 211 153 / 0.18);
  color: #6ee7b7;
}
.qp__badges {
  display: grid;
  gap: 0.5rem;
  margin-bottom: 1.4rem;
}
.qp__badges a {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  color: #f8fafc;
  font-weight: 700;
}
.qp__src {
  max-width: 52ch;
  margin: 1.4rem 0 0;
  font-size: 0.8rem;
  line-height: 1.5;
  color: #a3b0c4;
}
@media (max-width: 600px) {
  .qp__pad {
    padding: 1rem 1rem 1.25rem;
  }
  .qp__banner {
    padding-inline: 1rem;
  }
  .qp__marks {
    gap: 0.2rem;
  }
  .qp__marks li {
    width: 1.5rem;
    height: 1.5rem;
  }
  .qp__q {
    font-size: 1.1rem;
  }
  .qp__foot {
    flex-direction: column;
    align-items: stretch;
    min-height: 7.5rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  .qp__banner {
    transition: none;
  }
}
</style>
